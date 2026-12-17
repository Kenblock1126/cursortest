import { DatabaseSync } from 'node:sqlite';
import {
  db,
  createUser,
  EXPENSE_PRESETS,
  INCOME_PRESETS,
} from '../server/db.js';

const familyPath = process.env.FAMILY_DB || '/opt/family-ledger/family_ledger.db';
function passwordFor(username) {
  const key = `IMPORT_PASSWORD_${username.toUpperCase()}`;
  const value = process.env[key];
  if (!value) {
    console.error(`缺少环境变量 ${key}`);
    process.exit(1);
  }
  return value;
}

if (db.prepare(`SELECT id FROM ledgers WHERE name=?`).get('家庭账本')) {
  console.log('家庭账本已经在圆圆记账里，跳过导入');
  process.exit(0);
}

const presetIcon = new Map(
  [...EXPENSE_PRESETS, ...INCOME_PRESETS].map(([name, icon, color]) => [name, { icon, color }]),
);

function ensureCategory(userId, kind, name) {
  const label = [...String(name || '')].slice(0, 8).join('') || (kind === 'income' ? '其他收入' : '其他');
  const existing = db.prepare(`SELECT id FROM categories WHERE user_id=? AND kind=? AND name=?`).get(userId, kind, label);
  if (existing) return existing.id;
  const preset = presetIcon.get(label);
  const sort = db.prepare(`SELECT COALESCE(MAX(sort), 0) + 1 AS n FROM categories WHERE user_id=? AND kind=?`).get(userId, kind).n;
  const info = db.prepare(`
    INSERT INTO categories (user_id, name, kind, icon, color, sort, custom)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(userId, label, kind, preset?.icon || '📝', preset?.color || '#8A7E74', sort, preset ? 0 : 1);
  return Number(info.lastInsertRowid);
}

function ensureAccount(userId) {
  const existing = db.prepare(`SELECT id FROM accounts WHERE user_id=? AND name=?`).get(userId, '未分账户');
  if (existing) return existing.id;
  const sort = db.prepare(`SELECT COALESCE(MAX(sort), 0) + 1 AS n FROM accounts WHERE user_id=?`).get(userId).n;
  const info = db.prepare(`
    INSERT INTO accounts (user_id, name, type, icon, initial_cents, sort)
    VALUES (?, '未分账户', 'cash', '📒', 0, ?)
  `).run(userId, sort);
  return Number(info.lastInsertRowid);
}

function ensureLedger(userId, name, icon, color) {
  const existing = db.prepare(`SELECT id FROM ledgers WHERE user_id=? AND name=?`).get(userId, name);
  if (existing) return existing.id;
  const sort = db.prepare(`SELECT COALESCE(MAX(sort), 0) + 1 AS n FROM ledgers WHERE user_id=?`).get(userId).n;
  const info = db.prepare(`
    INSERT INTO ledgers (user_id, name, icon, color, sort, created_at)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(userId, name, icon, color, sort, new Date().toISOString());
  return Number(info.lastInsertRowid);
}

function grant(userId, ledgerId) {
  db.prepare(`
    INSERT INTO ledger_permissions (user_id, ledger_id, role) VALUES (?, ?, 'editor')
    ON CONFLICT(user_id, ledger_id) DO UPDATE SET role='editor'
  `).run(userId, ledgerId);
}

const family = new DatabaseSync(familyPath, { readOnly: true });

function userId(username, password, nickname, extra) {
  const existing = db.prepare(`SELECT id FROM users WHERE username=?`).get(username);
  if (existing) return existing.id;
  return createUser(username, password, nickname, extra);
}

const users = {
  admin: userId('admin', passwordFor('admin'), '管理员', { admin: true }),
  kenblock: userId('kenblock', passwordFor('kenblock'), 'kenblock'),
  lulu: userId('lulu', passwordFor('lulu'), '露露'),
};

const plans = [
  { sourceId: 1, name: '家庭账本', owner: 'admin', icon: '🏠', color: '#C2411D', share: ['kenblock', 'lulu'] },
  { sourceId: 2, name: '个人', owner: 'kenblock', icon: '📒', color: '#3D7A9A', share: [] },
  { sourceId: 3, name: '露露的', owner: 'lulu', icon: '🌿', color: '#3E6B4F', share: [] },
];

const insert = db.prepare(`
  INSERT INTO transactions (
    user_id, ledger_id, category_id, account_id, to_account_id, kind,
    amount_cents, note, tags, occurred_on, created_at
  ) VALUES (?, ?, ?, ?, NULL, ?, ?, ?, ?, ?, ?)
`);

let imported = 0;
let skippedDeleted = 0;
db.exec('BEGIN');
try {
  for (const plan of plans) {
    const ownerId = users[plan.owner];
    const ledgerId = ensureLedger(ownerId, plan.name, plan.icon, plan.color);
    const accountId = ensureAccount(ownerId);
    for (const person of plan.share) grant(users[person], ledgerId);
    const categories = family.prepare(`
      SELECT name, kind FROM categories WHERE ledger_id=? AND archived_at IS NULL
    `).all(plan.sourceId);
    const readers = [ownerId, ...plan.share.map((name) => users[name])];
    for (const category of categories) {
      for (const userId of readers) ensureCategory(userId, category.kind, category.name);
    }
    const rows = family.prepare(`
      SELECT t.kind, t.amount_cents, t.occurred_on, t.note, t.created_at, t.deleted_at,
             c.name AS category, m.name AS member
      FROM transactions t
      JOIN categories c ON c.id = t.category_id
      JOIN members m ON m.id = t.member_id
      WHERE t.ledger_id = ?
    `).all(plan.sourceId);
    for (const row of rows) {
      if (row.deleted_at) {
        skippedDeleted += 1;
        continue;
      }
      const categoryId = ensureCategory(ownerId, row.kind, row.category);
      insert.run(
        ownerId,
        ledgerId,
        categoryId,
        accountId,
        row.kind,
        row.amount_cents,
        String(row.note || '').slice(0, 100),
        row.member || '',
        row.occurred_on,
        row.created_at || new Date().toISOString(),
      );
      imported += 1;
    }
  }
  db.exec('COMMIT');
} catch (error) {
  try { db.exec('ROLLBACK'); } catch { /* already closed */ }
  throw error;
}

console.log(`imported ${imported}, skipped deleted ${skippedDeleted}`);
