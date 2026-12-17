import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { fileURLToPath } from 'url';
import { DatabaseSync } from 'node:sqlite';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dataDir = path.join(root, 'data');
fs.mkdirSync(dataDir, { recursive: true });

export const db = new DatabaseSync(path.join(dataDir, 'book.db'));
db.exec('PRAGMA journal_mode = WAL');
db.exec('PRAGMA foreign_keys = ON');

db.exec(`
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY,
  username TEXT UNIQUE NOT NULL,
  password_hash TEXT NOT NULL,
  nickname TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS sessions (
  token TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS ledgers (
  id INTEGER PRIMARY KEY,
  user_id INTEGER NOT NULL,
  name TEXT NOT NULL,
  icon TEXT NOT NULL,
  color TEXT NOT NULL,
  sort INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS accounts (
  id INTEGER PRIMARY KEY,
  user_id INTEGER NOT NULL,
  name TEXT NOT NULL,
  type TEXT NOT NULL,
  icon TEXT NOT NULL,
  initial_cents INTEGER NOT NULL DEFAULT 0,
  sort INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS categories (
  id INTEGER PRIMARY KEY,
  user_id INTEGER NOT NULL,
  name TEXT NOT NULL,
  kind TEXT NOT NULL,
  icon TEXT NOT NULL,
  color TEXT NOT NULL,
  sort INTEGER NOT NULL DEFAULT 0,
  custom INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS transactions (
  id INTEGER PRIMARY KEY,
  user_id INTEGER NOT NULL,
  ledger_id INTEGER NOT NULL,
  category_id INTEGER,
  account_id INTEGER NOT NULL,
  to_account_id INTEGER,
  kind TEXT NOT NULL,
  amount_cents INTEGER NOT NULL,
  note TEXT NOT NULL DEFAULT '',
  tags TEXT NOT NULL DEFAULT '',
  occurred_on TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS budgets (
  id INTEGER PRIMARY KEY,
  user_id INTEGER NOT NULL,
  ledger_id INTEGER NOT NULL,
  category_id INTEGER NOT NULL DEFAULT 0,
  month TEXT NOT NULL,
  amount_cents INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_tx_user_date ON transactions(user_id, occurred_on);
CREATE UNIQUE INDEX IF NOT EXISTS idx_budget ON budgets(user_id, ledger_id, category_id, month);
`);

const userColumns = db.prepare(`PRAGMA table_info(users)`).all().map((column) => column.name);
if (!userColumns.includes('is_admin')) {
  db.exec(`ALTER TABLE users ADD COLUMN is_admin INTEGER NOT NULL DEFAULT 0`);
}

db.exec(`
CREATE TABLE IF NOT EXISTS ledger_permissions (
  user_id INTEGER NOT NULL,
  ledger_id INTEGER NOT NULL,
  role TEXT NOT NULL CHECK(role IN ('viewer', 'editor')),
  PRIMARY KEY (user_id, ledger_id)
);
`);

export const EXPENSE_PRESETS = [
  ['餐饮', '🍜', '#E25B32'],
  ['交通', '🚌', '#3D7A9A'],
  ['购物', '🛒', '#D98324'],
  ['居家', '🏠', '#C46B4A'],
  ['娱乐', '🎬', '#7A5EA7'],
  ['医疗', '💊', '#2F8F7A'],
  ['学习', '📚', '#3E6B4F'],
  ['人情', '🎁', '#C4476A'],
  ['通讯', '📱', '#4C6E8A'],
  ['旅行', '✈️', '#2E8B8B'],
  ['美容', '💇', '#C45B7A'],
  ['运动', '⚽', '#3F7D4E'],
  ['宠物', '🐱', '#D98A2B'],
  ['其他', '📝', '#8A7E74'],
];

export const INCOME_PRESETS = [
  ['工资', '💰', '#1F8A5B'],
  ['奖金', '🧧', '#C2411D'],
  ['理财', '📈', '#2F6D8F'],
  ['红包', '🧧', '#D64545'],
  ['兼职', '💼', '#B47B2A'],
  ['其他收入', '📝', '#6B7C4E'],
];

export const COLOR_CHOICES = ['#C2411D', '#E25B32', '#D98324', '#2E8B8B', '#3D7A9A', '#3E6B4F', '#7A5EA7', '#C4476A'];

function pad(n) {
  return String(n).padStart(2, '0');
}

export function localToday() {
  const d = new Date();
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function localMonth() {
  return localToday().slice(0, 7);
}

function dateInMonth(dayNum) {
  const now = new Date();
  const last = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
  const day = Math.min(dayNum, last, now.getDate());
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(day)}`;
}

export function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 32).toString('hex');
  return `${salt}:${hash}`;
}

export function verifyPassword(password, stored) {
  const [salt, hash] = String(stored || '').split(':');
  if (!salt || !hash) return false;
  const verify = crypto.scryptSync(password, salt, 32);
  const left = Buffer.from(hash, 'hex');
  if (left.length !== verify.length) return false;
  return crypto.timingSafeEqual(left, verify);
}

export function withTx(fn) {
  db.exec('BEGIN');
  try {
    const result = fn();
    db.exec('COMMIT');
    return result;
  } catch (error) {
    try { db.exec('ROLLBACK'); } catch { /* already closed */ }
    throw error;
  }
}

function insertCategories(userId) {
  const stmt = db.prepare(`INSERT INTO categories (user_id, name, kind, icon, color, sort, custom) VALUES (?, ?, ?, ?, ?, ?, 0)`);
  EXPENSE_PRESETS.forEach(([name, icon, color], index) => stmt.run(userId, name, 'expense', icon, color, index));
  INCOME_PRESETS.forEach(([name, icon, color], index) => stmt.run(userId, name, 'income', icon, color, index));
}

function insertAccounts(userId, rows) {
  const stmt = db.prepare(`INSERT INTO accounts (user_id, name, type, icon, initial_cents, sort) VALUES (?, ?, ?, ?, ?, ?)`);
  rows.forEach((row, index) => stmt.run(userId, row[0], row[1], row[2], row[3], index));
}

function mapByName(rows) {
  return Object.fromEntries(rows.map((row) => [row.name, row]));
}

export function createUser(username, password, nickname, { demo = false, admin = false } = {}) {
  return withTx(() => {
    const now = new Date().toISOString();
    const info = db.prepare(`INSERT INTO users (username, password_hash, nickname, created_at) VALUES (?, ?, ?, ?)`).run(
      username,
      hashPassword(password),
      nickname,
      now,
    );
    const userId = Number(info.lastInsertRowid);
    const ledgerStmt = db.prepare(`INSERT INTO ledgers (user_id, name, icon, color, sort, created_at) VALUES (?, ?, ?, ?, ?, ?)`);
    ledgerStmt.run(userId, '日常', '🏠', '#C2411D', 0, now);
    if (demo) ledgerStmt.run(userId, '旅行', '✈️', '#2E8B8B', 1, now);
    insertCategories(userId);
    insertAccounts(userId, demo
      ? [
          ['现金', 'cash', '💵', 20000],
          ['微信', 'ewallet', '💬', 186000],
          ['支付宝', 'ewallet', '💙', 242000],
          ['招商银行', 'debit', '🏦', 3200000],
          ['信用卡', 'credit', '💳', 0],
          ['基金', 'invest', '📈', 1500000],
        ]
      : [
          ['现金', 'cash', '💵', 0],
          ['微信', 'ewallet', '💬', 0],
          ['支付宝', 'ewallet', '💙', 0],
          ['储蓄卡', 'debit', '🏦', 0],
          ['信用卡', 'credit', '💳', 0],
        ]);
    if (demo) seedDemo(userId, now);
    if (admin) db.prepare(`UPDATE users SET is_admin=1 WHERE id=?`).run(userId);
    return userId;
  });
}

function seedDemo(userId, now) {
  const ledgers = mapByName(db.prepare(`SELECT * FROM ledgers WHERE user_id=?`).all(userId));
  const accounts = mapByName(db.prepare(`SELECT * FROM accounts WHERE user_id=?`).all(userId));
  const categories = db.prepare(`SELECT * FROM categories WHERE user_id=?`).all(userId);
  const cat = (kind, name) => categories.find((row) => row.kind === kind && row.name === name).id;
  const tx = db.prepare(`
    INSERT INTO transactions (user_id, ledger_id, category_id, account_id, to_account_id, kind, amount_cents, note, tags, occurred_on, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const daily = ledgers['日常'].id;
  const travel = ledgers['旅行'].id;
  const today = localToday();
  const rows = [
    [1, 'expense', '餐饮', '微信', null, 1800, '早饭', ''],
    [1, 'expense', '交通', '支付宝', null, 600, '地铁', '通勤'],
    [1, 'expense', '餐饮', '微信', null, 3200, '午饭', ''],
    [2, 'expense', '餐饮', '微信', null, 2100, '咖啡', ''],
    [2, 'expense', '购物', '支付宝', null, 8640, '超市', ''],
    [3, 'expense', '居家', '招商银行', null, 280000, '房租', ''],
    [3, 'expense', '餐饮', '微信', null, 6800, '晚饭', ''],
    [4, 'expense', '娱乐', '支付宝', null, 7500, '电影', '周末'],
    [4, 'expense', '购物', '信用卡', null, 39900, '耳机', ''],
    [5, 'income', '工资', '招商银行', null, 1860000, '本月工资', ''],
    [5, 'expense', '交通', '支付宝', null, 400, '地铁', '通勤'],
    [6, 'expense', '餐饮', '微信', null, 4200, '外卖', ''],
    [6, 'expense', '交通', '信用卡', null, 26000, '加油', ''],
    [7, 'expense', '购物', '支付宝', null, 5300, '日用品', ''],
    [8, 'transfer', null, '招商银行', '信用卡', 40000, '信用卡还款', ''],
    [8, 'transfer', null, '招商银行', '基金', 100000, '基金定投', ''],
    [9, 'expense', '餐饮', '微信', null, 2900, '午饭', ''],
    [10, 'expense', '交通', '支付宝', null, 3400, '打车', ''],
    [11, 'expense', '人情', '微信', null, 18600, '聚餐', '朋友'],
    [12, 'expense', '学习', '支付宝', null, 5900, '买书', ''],
    [13, 'expense', '医疗', '微信', null, 4600, '药店', ''],
    [14, 'expense', '娱乐', '支付宝', null, 3800, '零食', '周末'],
    [15, 'expense', '餐饮', '微信', null, 3100, '午饭', ''],
  ];
  for (const [day, kind, category, account, toAccount, amount, note, tags] of rows) {
    tx.run(
      userId,
      daily,
      category ? cat(kind === 'income' ? 'income' : 'expense', category) : null,
      accounts[account].id,
      toAccount ? accounts[toAccount].id : null,
      kind,
      amount,
      note,
      tags,
      dateInMonth(day),
      now,
    );
  }
  tx.run(userId, daily, cat('expense', '餐饮'), accounts['支付宝'].id, null, 'expense', 1600, '早饭', '', today, now);
  tx.run(userId, daily, cat('expense', '交通'), accounts['支付宝'].id, null, 'expense', 600, '地铁', '通勤', today, now);
  tx.run(userId, travel, cat('expense', '旅行'), accounts['招商银行'].id, null, 'expense', 86000, '机票', '', dateInMonth(11), now);
  tx.run(userId, travel, cat('expense', '旅行'), accounts['支付宝'].id, null, 'expense', 42000, '酒店', '', dateInMonth(12), now);
  tx.run(userId, travel, cat('expense', '餐饮'), accounts['微信'].id, null, 'expense', 12800, '当地吃饭', '', dateInMonth(13), now);

  const budget = db.prepare(`INSERT INTO budgets (user_id, ledger_id, category_id, month, amount_cents) VALUES (?, ?, ?, ?, ?)`);
  const month = localMonth();
  budget.run(userId, daily, 0, month, 600000);
  budget.run(userId, daily, cat('expense', '餐饮'), month, 120000);
  budget.run(userId, daily, cat('expense', '购物'), month, 80000);
  budget.run(userId, daily, cat('expense', '交通'), month, 30000);
  budget.run(userId, travel, 0, month, 200000);
}

export function ensureDemo() {
  const existing = db.prepare(`SELECT id FROM users WHERE username=?`).get('demo');
  if (existing) return;
  createUser('demo', 'demo123', '演示', { demo: true });
}

export function owned(table, id, userId) {
  const allowed = new Set(['ledgers', 'accounts', 'categories', 'transactions']);
  if (!allowed.has(table)) throw new Error('bad table');
  return db.prepare(`SELECT * FROM ${table} WHERE id=? AND user_id=?`).get(id, userId);
}

function applyDelta(account, tx) {
  const credit = account.type === 'credit';
  const amount = tx.amount_cents;
  if (tx.kind === 'expense' && tx.account_id === account.id) return credit ? amount : -amount;
  if (tx.kind === 'income' && tx.account_id === account.id) return credit ? -amount : amount;
  if (tx.kind === 'transfer' && tx.account_id === account.id) return credit ? amount : -amount;
  if (tx.kind === 'transfer' && tx.to_account_id === account.id) return credit ? -amount : amount;
  return 0;
}

export function accountsWithBalance(userId) {
  const accounts = db.prepare(`SELECT * FROM accounts WHERE user_id=? ORDER BY sort, id`).all(userId);
  const txs = db.prepare(`SELECT kind, account_id, to_account_id, amount_cents FROM transactions WHERE user_id=?`).all(userId);
  return accounts.map((account) => {
    const delta = txs.reduce((sum, tx) => sum + applyDelta(account, tx), 0);
    return { ...account, balance_cents: account.initial_cents + delta };
  });
}

export function netWorth(accounts) {
  return accounts.reduce((sum, account) => sum + (account.type === 'credit' ? -account.balance_cents : account.balance_cents), 0);
}

const TX_SELECT = `
  SELECT t.id, t.ledger_id, t.category_id, t.account_id, t.to_account_id,
         t.kind, t.amount_cents, t.note, t.tags, t.occurred_on, t.created_at,
         c.name AS category_name, c.icon AS category_icon, c.color AS category_color,
         a.name AS account_name, a.icon AS account_icon, a.type AS account_type,
         b.name AS to_account_name, b.icon AS to_account_icon,
         l.name AS ledger_name, l.icon AS ledger_icon, l.color AS ledger_color
  FROM transactions t
  JOIN ledgers l ON l.id = t.ledger_id
  JOIN accounts a ON a.id = t.account_id
  LEFT JOIN accounts b ON b.id = t.to_account_id
  LEFT JOIN categories c ON c.id = t.category_id
`;

export function accessibleLedgerIds(user) {
  if (user.is_admin) return db.prepare(`SELECT id FROM ledgers ORDER BY sort, id`).all().map((row) => row.id);
  return db.prepare(`
    SELECT id FROM ledgers WHERE user_id = ?
    UNION
    SELECT ledger_id FROM ledger_permissions WHERE user_id = ?
  `).all(user.id, user.id).map((row) => row.id);
}

export function ledgerRole(user, ledgerId) {
  const ledger = db.prepare(`SELECT id, user_id FROM ledgers WHERE id=?`).get(ledgerId);
  if (!ledger) return null;
  if (user.is_admin) return ledger.user_id === user.id ? 'owner' : 'admin';
  if (ledger.user_id === user.id) return 'owner';
  return db.prepare(`SELECT role FROM ledger_permissions WHERE user_id=? AND ledger_id=?`).get(user.id, ledgerId)?.role || null;
}

export function canReadLedger(user, ledgerId) {
  return Boolean(ledgerRole(user, ledgerId));
}

export function canWriteLedger(user, ledgerId) {
  const role = ledgerRole(user, ledgerId);
  return role === 'owner' || role === 'admin' || role === 'editor';
}

export function ledgersFor(user) {
  const rows = user.is_admin
    ? db.prepare(`SELECT id, name, icon, color, sort, user_id FROM ledgers ORDER BY sort, id`).all()
    : db.prepare(`
        SELECT l.id, l.name, l.icon, l.color, l.sort, l.user_id,
               CASE WHEN l.user_id = ? THEN 'owner' ELSE p.role END AS role
        FROM ledgers l
        LEFT JOIN ledger_permissions p ON p.ledger_id = l.id AND p.user_id = ?
        WHERE l.user_id = ? OR p.user_id = ?
        ORDER BY l.sort, l.id
      `).all(user.id, user.id, user.id, user.id);
  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    icon: row.icon,
    color: row.color,
    sort: row.sort,
    role: user.is_admin ? (row.user_id === user.id ? 'owner' : 'admin') : row.role,
  }));
}

function ledgerScope(user, ledgerId) {
  if (ledgerId) return canReadLedger(user, ledgerId) ? [Number(ledgerId)] : [];
  return accessibleLedgerIds(user);
}

export function listTransactions(user, { from, to, ledgerId = 0, q = '' }) {
  const scope = ledgerScope(user, ledgerId);
  if (!scope.length) return [];
  const marks = scope.map(() => '?').join(',');
  const like = q ? `%${String(q).replace(/[%_]/g, '')}%` : '';
  return db.prepare(`${TX_SELECT}
    WHERE t.ledger_id IN (${marks})
      AND t.occurred_on >= ?
      AND t.occurred_on <= ?
      AND (? = '' OR t.note LIKE ? OR t.tags LIKE ? OR IFNULL(c.name, '') LIKE ? OR a.name LIKE ?)
    ORDER BY t.occurred_on DESC, t.id DESC
    LIMIT 2000
  `).all(...scope, from, to, like, like, like, like, like);
}

export function listBudgets(user, month, ledgerId = 0) {
  const scope = ledgerScope(user, ledgerId);
  if (!scope.length) return [];
  const marks = scope.map(() => '?').join(',');
  return db.prepare(`
    SELECT b.id, b.ledger_id, b.category_id, b.month, b.amount_cents,
           l.name AS ledger_name, c.name AS category_name, c.icon AS category_icon, c.color AS category_color
    FROM budgets b
    JOIN ledgers l ON l.id = b.ledger_id
    LEFT JOIN categories c ON c.id = b.category_id
    WHERE b.ledger_id IN (${marks}) AND b.month = ?
    ORDER BY b.category_id, b.ledger_id
  `).all(...scope, month);
}

export function recentDates(user) {
  const ids = accessibleLedgerIds(user);
  if (!ids.length) return [];
  const marks = ids.map(() => '?').join(',');
  const d = new Date();
  d.setDate(d.getDate() - 120);
  const since = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  return db.prepare(`SELECT DISTINCT occurred_on FROM transactions WHERE ledger_id IN (${marks}) AND occurred_on>=? ORDER BY occurred_on`).all(...ids, since).map((row) => row.occurred_on);
}

export function collectTags(user) {
  const ids = accessibleLedgerIds(user);
  if (!ids.length) return [];
  const marks = ids.map(() => '?').join(',');
  const rows = db.prepare(`SELECT tags FROM transactions WHERE ledger_id IN (${marks}) AND tags != '' ORDER BY id DESC LIMIT 300`).all(...ids);
  const tags = new Set();
  for (const row of rows) {
    for (const tag of row.tags.split(',')) if (tag) tags.add(tag);
  }
  return [...tags].slice(0, 40);
}

export function publicUser(row) {
  return { id: row.id, username: row.username, nickname: row.nickname, isAdmin: Boolean(row.is_admin) };
}
