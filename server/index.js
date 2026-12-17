import path from 'path';
import fs from 'fs';
import crypto from 'crypto';
import { fileURLToPath } from 'url';
import express from 'express';
import cookieParser from 'cookie-parser';
import { parseBookText } from './parser.js';
import {
  db,
  ensureDemo,
  createUser,
  hashPassword,
  verifyPassword,
  owned,
  accountsWithBalance,
  netWorth,
  listTransactions,
  listBudgets,
  recentDates,
  collectTags,
  publicUser,
  localToday,
  COLOR_CHOICES,
  accessibleLedgerIds,
  ledgerRole,
  canReadLedger,
  canWriteLedger,
  ledgersFor,
} from './db.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = Number(process.env.PORT || 8787);
const HOST = process.env.HOST || '0.0.0.0';

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function isDate(value) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value || '');
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(year, month - 1, day);
  return date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day;
}

function isMonth(value) {
  return /^\d{4}-\d{2}$/.test(value || '') && isDate(`${value}-01`);
}

function monthBounds(month) {
  const [year, mon] = month.split('-').map(Number);
  const last = new Date(year, mon, 0).getDate();
  return { from: `${month}-01`, to: `${month}-${String(last).padStart(2, '0')}` };
}

function normTags(tags) {
  const list = Array.isArray(tags) ? tags : String(tags || '').split(/[\s,，]+/);
  return [...new Set(list.map((tag) => tag.trim()).filter(Boolean))].slice(0, 8).join(',');
}

function yuanToCents(raw) {
  const text = String(raw).replace(/[¥,\s]/g, '');
  if (!/^\d+(\.\d{1,2})?$/.test(text)) return null;
  const [a, b = ''] = text.split('.');
  return Number(a) * 100 + Number((b + '00').slice(0, 2));
}

function parseCsv(text) {
  return text.replace(/^\uFEFF/, '').split(/\r?\n/).filter((line) => line.trim()).map((line) => {
    const cells = [];
    let current = '';
    let quoted = false;
    for (let i = 0; i < line.length; i += 1) {
      const ch = line[i];
      if (quoted) {
        if (ch === '"' && line[i + 1] === '"') {
          current += '"';
          i += 1;
        } else if (ch === '"') quoted = false;
        else current += ch;
      } else if (ch === '"') quoted = true;
      else if (ch === ',') {
        cells.push(current.trim());
        current = '';
      } else current += ch;
    }
    cells.push(current.trim());
    return cells;
  });
}

function csvCell(value) {
  const text = String(value ?? '');
  if (/[",\n]/.test(text)) return `"${text.replace(/"/g, '""')}"`;
  return text;
}

const app = express();
app.use(express.json({ limit: '2mb' }));
app.use(cookieParser());

function wrap(fn) {
  return (req, res) => {
    try {
      fn(req, res);
    } catch (error) {
      if (error instanceof HttpError) {
        res.status(error.status).json({ error: error.message });
        return;
      }
      console.error(error);
      res.status(500).json({ error: '服务器开小差了' });
    }
  };
}

function auth(req, res, next) {
  const token = req.cookies?.sid;
  if (!token) return res.status(401).json({ error: '请先登录' });
  const user = db.prepare(`
    SELECT u.id, u.username, u.nickname, u.is_admin FROM sessions s
    JOIN users u ON u.id = s.user_id WHERE s.token = ?
  `).get(token);
  if (!user) return res.status(401).json({ error: '登录已过期' });
  req.user = user;
  next();
}

function setSession(res, userId) {
  const token = crypto.randomBytes(24).toString('hex');
  db.prepare(`INSERT INTO sessions (token, user_id, created_at) VALUES (?, ?, ?)`).run(token, userId, new Date().toISOString());
  res.cookie('sid', token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: 30 * 24 * 3600 * 1000,
  });
}

function ledgerIdOf(req) {
  const raw = req.query.ledgerId;
  if (!raw || raw === 'all') return 0;
  const id = Number(raw);
  if (!canReadLedger(req.user, id)) throw new HttpError(404, '没有这个账本');
  return id;
}

function requireAdmin(req) {
  if (!req.user.is_admin) throw new HttpError(403, '只有管理员能做这件事');
}

function readRange(req) {
  if (req.query.month) {
    if (!isMonth(req.query.month)) throw new HttpError(400, '月份不对');
    return monthBounds(req.query.month);
  }
  const from = req.query.from || `${localToday().slice(0, 7)}-01`;
  const to = req.query.to || localToday();
  if (!isDate(from) || !isDate(to) || from > to) throw new HttpError(400, '日期范围不对');
  const span = (new Date(`${to}T00:00:00`) - new Date(`${from}T00:00:00`)) / 86400000;
  if (span > 400) throw new HttpError(400, '一次最多看 400 天');
  return { from, to };
}

function loadBootstrap(user) {
  const accounts = accountsWithBalance(user.id);
  return {
    user: publicUser(user),
    ledgers: ledgersFor(user),
    accounts,
    netWorth: netWorth(accounts),
    categories: db.prepare(`SELECT id, name, kind, icon, color, sort, custom FROM categories WHERE user_id=? ORDER BY kind, sort, id`).all(user.id),
    tags: collectTags(user),
    recentDates: recentDates(user),
  };
}

app.get('/api/health', wrap((req, res) => {
  res.json({ ok: true });
}));

app.post('/api/auth/register', wrap((req, res) => {
  const username = String(req.body?.username || '').trim();
  const password = String(req.body?.password || '');
  const nickname = String(req.body?.nickname || username).trim().slice(0, 20) || username;
  if (!/^[\w\u4e00-\u9fa5]{2,20}$/.test(username)) throw new HttpError(400, '用户名用 2 到 20 位中文、字母或数字');
  if (password.length < 6 || password.length > 64) throw new HttpError(400, '密码至少 6 位');
  if (process.env.NODE_ENV === 'production') throw new HttpError(403, '请让管理员开账号');
  if (db.prepare(`SELECT id FROM users WHERE username=?`).get(username)) throw new HttpError(409, '这个用户名已经有人用了');
  const userId = createUser(username, password, nickname);
  setSession(res, userId);
  const user = db.prepare(`SELECT id, username, nickname, is_admin FROM users WHERE id=?`).get(userId);
  res.json(publicUser(user));
}));

app.post('/api/auth/login', wrap((req, res) => {
  const username = String(req.body?.username || '').trim();
  const password = String(req.body?.password || '');
  const user = db.prepare(`SELECT * FROM users WHERE username=?`).get(username);
  if (!user || !verifyPassword(password, user.password_hash)) throw new HttpError(401, '用户名或密码不对');
  setSession(res, user.id);
  res.json(publicUser(user));
}));

app.post('/api/auth/logout', wrap((req, res) => {
  if (req.cookies?.sid) db.prepare(`DELETE FROM sessions WHERE token=?`).run(req.cookies.sid);
  res.clearCookie('sid', { path: '/' });
  res.json({ ok: true });
}));

app.get('/api/me', auth, wrap((req, res) => {
  res.json(publicUser(req.user));
}));

app.patch('/api/me', auth, wrap((req, res) => {
  const nickname = String(req.body?.nickname || '').trim();
  if (!nickname || nickname.length > 20) throw new HttpError(400, '昵称用 1 到 20 个字');
  db.prepare(`UPDATE users SET nickname=? WHERE id=?`).run(nickname, req.user.id);
  res.json({ ...publicUser(req.user), nickname });
}));

app.post('/api/me/password', auth, wrap((req, res) => {
  const current = String(req.body?.current || '');
  const next = String(req.body?.next || '');
  const user = db.prepare(`SELECT password_hash FROM users WHERE id=?`).get(req.user.id);
  if (!verifyPassword(current, user.password_hash)) throw new HttpError(401, '原来的密码不对');
  if (next.length < 6 || next.length > 64) throw new HttpError(400, '新密码至少 6 位');
  db.prepare(`UPDATE users SET password_hash=? WHERE id=?`).run(hashPassword(next), req.user.id);
  res.json({ ok: true });
}));

app.get('/api/bootstrap', auth, wrap((req, res) => {
  res.json(loadBootstrap(req.user));
}));

app.get('/api/ledgers', auth, wrap((req, res) => {
  res.json(ledgersFor(req.user));
}));

app.post('/api/ledgers', auth, wrap((req, res) => {
  const name = String(req.body?.name || '').trim();
  const icon = String(req.body?.icon || '📒').slice(0, 4) || '📒';
  const color = COLOR_CHOICES.includes(req.body?.color) ? req.body.color : COLOR_CHOICES[0];
  if (!name || name.length > 12) throw new HttpError(400, '账本名用 1 到 12 个字');
  const sort = db.prepare(`SELECT COALESCE(MAX(sort), 0) + 1 AS n FROM ledgers WHERE user_id=?`).get(req.user.id).n;
  const info = db.prepare(`INSERT INTO ledgers (user_id, name, icon, color, sort, created_at) VALUES (?, ?, ?, ?, ?, ?)`).run(
    req.user.id, name, icon, color, sort, new Date().toISOString(),
  );
  res.json(owned('ledgers', Number(info.lastInsertRowid), req.user.id));
}));

app.patch('/api/ledgers/:id', auth, wrap((req, res) => {
  const row = owned('ledgers', Number(req.params.id), req.user.id);
  if (!row) throw new HttpError(404, '没有这个账本');
  const name = String(req.body?.name ?? row.name).trim();
  const icon = String(req.body?.icon ?? row.icon).slice(0, 4) || row.icon;
  const color = COLOR_CHOICES.includes(req.body?.color) ? req.body.color : row.color;
  if (!name || name.length > 12) throw new HttpError(400, '账本名用 1 到 12 个字');
  db.prepare(`UPDATE ledgers SET name=?, icon=?, color=? WHERE id=?`).run(name, icon, color, row.id);
  res.json(owned('ledgers', row.id, req.user.id));
}));

app.delete('/api/ledgers/:id', auth, wrap((req, res) => {
  const row = db.prepare(`SELECT * FROM ledgers WHERE id=?`).get(Number(req.params.id));
  const role = row && ledgerRole(req.user, row.id);
  if (!row || (role !== 'owner' && role !== 'admin')) throw new HttpError(404, '没有这个账本');
  const count = db.prepare(`SELECT COUNT(*) AS n FROM ledgers WHERE user_id=?`).get(row.user_id).n;
  if (count <= 1) throw new HttpError(400, '至少留一本账');
  db.exec('BEGIN');
  try {
    db.prepare(`DELETE FROM transactions WHERE ledger_id=?`).run(row.id);
    db.prepare(`DELETE FROM budgets WHERE ledger_id=?`).run(row.id);
    db.prepare(`DELETE FROM ledger_permissions WHERE ledger_id=?`).run(row.id);
    db.prepare(`DELETE FROM ledgers WHERE id=?`).run(row.id);
    db.exec('COMMIT');
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
  res.json({ ok: true });
}));

app.post('/api/accounts', auth, wrap((req, res) => {
  const name = String(req.body?.name || '').trim();
  const type = ['cash', 'debit', 'ewallet', 'credit', 'invest'].includes(req.body?.type) ? req.body.type : 'cash';
  const icon = String(req.body?.icon || '💳').slice(0, 4) || '💳';
  const initial = Number(req.body?.initialCents);
  if (!name || name.length > 16) throw new HttpError(400, '账户名用 1 到 16 个字');
  if (!Number.isInteger(initial) || initial < -999999999 || initial > 999999999) throw new HttpError(400, '初始余额不对');
  const sort = db.prepare(`SELECT COALESCE(MAX(sort), 0) + 1 AS n FROM accounts WHERE user_id=?`).get(req.user.id).n;
  const info = db.prepare(`INSERT INTO accounts (user_id, name, type, icon, initial_cents, sort) VALUES (?, ?, ?, ?, ?, ?)`).run(
    req.user.id, name, type, icon, initial, sort,
  );
  res.json(accountsWithBalance(req.user.id).find((row) => row.id === Number(info.lastInsertRowid)));
}));

app.patch('/api/accounts/:id', auth, wrap((req, res) => {
  const row = owned('accounts', Number(req.params.id), req.user.id);
  if (!row) throw new HttpError(404, '没有这个账户');
  const name = String(req.body?.name ?? row.name).trim();
  const icon = String(req.body?.icon ?? row.icon).slice(0, 4) || row.icon;
  const initial = req.body?.initialCents === undefined ? row.initial_cents : Number(req.body.initialCents);
  if (!name || name.length > 16) throw new HttpError(400, '账户名用 1 到 16 个字');
  if (!Number.isInteger(initial) || Math.abs(initial) > 999999999) throw new HttpError(400, '初始余额不对');
  db.prepare(`UPDATE accounts SET name=?, icon=?, initial_cents=? WHERE id=?`).run(name, icon, initial, row.id);
  res.json(accountsWithBalance(req.user.id).find((account) => account.id === row.id));
}));

app.delete('/api/accounts/:id', auth, wrap((req, res) => {
  const row = owned('accounts', Number(req.params.id), req.user.id);
  if (!row) throw new HttpError(404, '没有这个账户');
  const used = db.prepare(`SELECT COUNT(*) AS n FROM transactions WHERE user_id=? AND (account_id=? OR to_account_id=?)`).get(req.user.id, row.id, row.id).n;
  if (used) throw new HttpError(400, '这个账户已经有账单，不能删');
  const count = db.prepare(`SELECT COUNT(*) AS n FROM accounts WHERE user_id=?`).get(req.user.id).n;
  if (count <= 1) throw new HttpError(400, '至少留一个账户');
  db.prepare(`DELETE FROM accounts WHERE id=?`).run(row.id);
  res.json({ ok: true });
}));

app.post('/api/categories', auth, wrap((req, res) => {
  const name = String(req.body?.name || '').trim();
  const kind = req.body?.kind === 'income' ? 'income' : 'expense';
  const icon = String(req.body?.icon || '📝').slice(0, 4) || '📝';
  const color = COLOR_CHOICES.includes(req.body?.color) ? req.body.color : '#8A7E74';
  if (!name || name.length > 8) throw new HttpError(400, '分类名用 1 到 8 个字');
  const dup = db.prepare(`SELECT id FROM categories WHERE user_id=? AND kind=? AND name=?`).get(req.user.id, kind, name);
  if (dup) throw new HttpError(409, '已经有这个分类了');
  const sort = db.prepare(`SELECT COALESCE(MAX(sort), 0) + 1 AS n FROM categories WHERE user_id=? AND kind=?`).get(req.user.id, kind).n;
  const info = db.prepare(`INSERT INTO categories (user_id, name, kind, icon, color, sort, custom) VALUES (?, ?, ?, ?, ?, ?, 1)`).run(
    req.user.id, name, kind, icon, color, sort,
  );
  res.json(owned('categories', Number(info.lastInsertRowid), req.user.id));
}));

app.patch('/api/categories/:id', auth, wrap((req, res) => {
  const row = owned('categories', Number(req.params.id), req.user.id);
  if (!row) throw new HttpError(404, '没有这个分类');
  const name = String(req.body?.name ?? row.name).trim();
  const icon = String(req.body?.icon ?? row.icon).slice(0, 4) || row.icon;
  const color = COLOR_CHOICES.includes(req.body?.color) ? req.body.color : row.color;
  if (!name || name.length > 8) throw new HttpError(400, '分类名用 1 到 8 个字');
  db.prepare(`UPDATE categories SET name=?, icon=?, color=? WHERE id=?`).run(name, icon, color, row.id);
  res.json(owned('categories', row.id, req.user.id));
}));

app.delete('/api/categories/:id', auth, wrap((req, res) => {
  const row = owned('categories', Number(req.params.id), req.user.id);
  if (!row) throw new HttpError(404, '没有这个分类');
  const used = db.prepare(`SELECT COUNT(*) AS n FROM transactions WHERE user_id=? AND category_id=?`).get(req.user.id, row.id).n;
  if (used) throw new HttpError(400, '这个分类已经有账单，不能删');
  db.prepare(`DELETE FROM budgets WHERE user_id=? AND category_id=?`).run(req.user.id, row.id);
  db.prepare(`DELETE FROM categories WHERE id=?`).run(row.id);
  res.json({ ok: true });
}));

function usableAccount(req, accountId, existingId) {
  const account = db.prepare(`SELECT * FROM accounts WHERE id=?`).get(accountId);
  if (!account) return null;
  if (account.user_id === req.user.id) return account;
  if (existingId && account.id === existingId) return account;
  return null;
}

function usableCategory(req, categoryId, existingId, kind) {
  const category = db.prepare(`SELECT * FROM categories WHERE id=?`).get(categoryId);
  if (!category || category.kind !== kind) return null;
  if (category.user_id === req.user.id) return category;
  if (existingId && category.id === existingId) return category;
  return null;
}

function readTransaction(req, existing) {
  const kind = req.body?.kind || existing?.kind;
  if (!['expense', 'income', 'transfer'].includes(kind)) throw new HttpError(400, '类型不对');
  const amount = Number(req.body?.amountCents ?? existing?.amount_cents);
  if (!Number.isInteger(amount) || amount <= 0 || amount > 999999999) throw new HttpError(400, '金额要大于 0');
  const occurredOn = req.body?.occurredOn || existing?.occurred_on || localToday();
  if (!isDate(occurredOn)) throw new HttpError(400, '日期不对');
  const ledgerId = Number(req.body?.ledgerId ?? existing?.ledger_id);
  if (!canWriteLedger(req.user, ledgerId)) throw new HttpError(403, '这本账你只能看');
  const accountId = Number(req.body?.accountId ?? existing?.account_id);
  const account = usableAccount(req, accountId, existing?.account_id);
  if (!account) throw new HttpError(400, '账户不对');
  let categoryId = null;
  let toAccountId = null;
  if (kind === 'transfer') {
    toAccountId = Number(req.body?.toAccountId ?? existing?.to_account_id);
    const target = usableAccount(req, toAccountId, existing?.to_account_id);
    if (!target) throw new HttpError(400, '转入账户不对');
    if (target.id === account.id) throw new HttpError(400, '转出和转入要是两个账户');
  } else {
    categoryId = Number(req.body?.categoryId ?? existing?.category_id);
    const category = usableCategory(req, categoryId, existing?.category_id, kind);
    if (!category) throw new HttpError(400, '分类和收支对不上');
  }
  const note = String(req.body?.note ?? existing?.note ?? '').trim().slice(0, 100);
  const tags = normTags(req.body?.tags ?? existing?.tags ?? '');
  return { kind, amount, occurredOn, ledgerId, accountId, categoryId, toAccountId, note, tags };
}

app.get('/api/transactions', auth, wrap((req, res) => {
  const { from, to } = readRange(req);
  res.json(listTransactions(req.user, { from, to, ledgerId: ledgerIdOf(req), q: String(req.query.q || '') }));
}));

app.post('/api/transactions', auth, wrap((req, res) => {
  const row = readTransaction(req);
  const info = db.prepare(`
    INSERT INTO transactions (user_id, ledger_id, category_id, account_id, to_account_id, kind, amount_cents, note, tags, occurred_on, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(req.user.id, row.ledgerId, row.categoryId, row.accountId, row.toAccountId, row.kind, row.amount, row.note, row.tags, row.occurredOn, new Date().toISOString());
  const saved = listTransactions(req.user, { from: row.occurredOn, to: row.occurredOn }).find((item) => item.id === Number(info.lastInsertRowid));
  res.json(saved);
}));

app.patch('/api/transactions/:id', auth, wrap((req, res) => {
  const existing = db.prepare(`SELECT * FROM transactions WHERE id=?`).get(Number(req.params.id));
  if (!existing || !canWriteLedger(req.user, existing.ledger_id)) throw new HttpError(404, '没有这笔账');
  const row = readTransaction(req, existing);
  db.prepare(`
    UPDATE transactions
    SET ledger_id=?, category_id=?, account_id=?, to_account_id=?, kind=?, amount_cents=?, note=?, tags=?, occurred_on=?
    WHERE id=?
  `).run(row.ledgerId, row.categoryId, row.accountId, row.toAccountId, row.kind, row.amount, row.note, row.tags, row.occurredOn, existing.id);
  const saved = listTransactions(req.user, { from: row.occurredOn, to: row.occurredOn }).find((item) => item.id === existing.id);
  res.json(saved);
}));

app.delete('/api/transactions/:id', auth, wrap((req, res) => {
  const existing = db.prepare(`SELECT * FROM transactions WHERE id=?`).get(Number(req.params.id));
  if (!existing || !canWriteLedger(req.user, existing.ledger_id)) throw new HttpError(404, '没有这笔账');
  db.prepare(`DELETE FROM transactions WHERE id=?`).run(existing.id);
  res.json({ ok: true });
}));

app.get('/api/budgets', auth, wrap((req, res) => {
  const month = req.query.month || localToday().slice(0, 7);
  if (!isMonth(month)) throw new HttpError(400, '月份不对');
  res.json(listBudgets(req.user, month, ledgerIdOf(req)));
}));

app.put('/api/budgets', auth, wrap((req, res) => {
  const month = req.body?.month;
  if (!isMonth(month)) throw new HttpError(400, '月份不对');
  const ledgerId = Number(req.body?.ledgerId);
  if (!canWriteLedger(req.user, ledgerId)) throw new HttpError(403, '这本账你只能看');
  const ledger = db.prepare(`SELECT * FROM ledgers WHERE id=?`).get(ledgerId);
  const categoryId = Number(req.body?.categoryId || 0);
  if (categoryId !== 0) {
    const category = owned('categories', categoryId, req.user.id);
    if (!category || category.kind !== 'expense') throw new HttpError(400, '只能给支出分类设预算');
  }
  const amount = Number(req.body?.amountCents);
  if (!Number.isInteger(amount) || amount < 0 || amount > 999999999) throw new HttpError(400, '预算金额不对');
  if (amount === 0) {
    db.prepare(`DELETE FROM budgets WHERE user_id=? AND ledger_id=? AND category_id=? AND month=?`).run(req.user.id, ledger.id, categoryId, month);
  } else {
    db.prepare(`
      INSERT INTO budgets (user_id, ledger_id, category_id, month, amount_cents)
      VALUES (?, ?, ?, ?, ?)
      ON CONFLICT(user_id, ledger_id, category_id, month) DO UPDATE SET amount_cents=excluded.amount_cents
    `).run(req.user.id, ledger.id, categoryId, month, amount);
  }
  res.json(listBudgets(req.user, month, ledger.id));
}));

app.post('/api/parse', auth, wrap((req, res) => {
  const today = isDate(req.body?.today) ? req.body.today : localToday();
  const categories = db.prepare(`SELECT id, name, kind, icon FROM categories WHERE user_id=?`).all(req.user.id);
  res.json(parseBookText(req.body?.text, { today, categories }));
}));

app.get('/api/export', auth, wrap((req, res) => {
  const ledgerId = ledgerIdOf(req);
  const rows = listTransactions(req.user, { from: '2000-01-01', to: '2099-12-31', ledgerId });
  const kindLabel = { expense: '支出', income: '收入', transfer: '转账' };
  const lines = [['日期', '类型', '分类', '金额', '账户', '转入账户', '账本', '备注', '标签'].join(',')];
  for (const row of [...rows].reverse()) {
    lines.push([
      row.occurred_on,
      kindLabel[row.kind],
      row.category_name || '',
      (row.amount_cents / 100).toFixed(2),
      row.account_name,
      row.to_account_name || '',
      row.ledger_name,
      row.note,
      row.tags,
    ].map(csvCell).join(','));
  }
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', "attachment; filename=yuanyuan.csv; filename*=UTF-8''%E5%9C%86%E5%9C%86%E8%AE%B0%E8%B4%A6.csv");
  res.send(`\uFEFF${lines.join('\n')}`);
}));

app.post('/api/import', auth, wrap((req, res) => {
  const table = parseCsv(String(req.body?.csv || ''));
  if (!table.length) throw new HttpError(400, '文件是空的');
  let start = 0;
  if (table[0][0]?.includes('日期')) start = 1;
  const kindMap = { 支出: 'expense', 收入: 'income', 转账: 'transfer', expense: 'expense', income: 'income', transfer: 'transfer' };
  const errors = [];
  let created = 0;
  const findOrCreate = {
    ledger(name) {
      const label = (name || '日常').slice(0, 12);
      const ids = accessibleLedgerIds(req.user);
      if (ids.length) {
        const marks = ids.map(() => '?').join(',');
        const found = db.prepare(`SELECT * FROM ledgers WHERE name=? AND id IN (${marks})`).all(label, ...ids)
          .find((item) => canWriteLedger(req.user, item.id));
        if (found) return found;
        const locked = db.prepare(`SELECT id FROM ledgers WHERE name=? AND id IN (${marks})`).get(label, ...ids);
        if (locked) throw new HttpError(403, `「${label}」你只能看，不能导入`);
      }
      let row = db.prepare(`SELECT * FROM ledgers WHERE user_id=? AND name=?`).get(req.user.id, label);
      if (!row) {
        const sort = db.prepare(`SELECT COALESCE(MAX(sort), 0) + 1 AS n FROM ledgers WHERE user_id=?`).get(req.user.id).n;
        const info = db.prepare(`INSERT INTO ledgers (user_id, name, icon, color, sort, created_at) VALUES (?, ?, '📒', '#C2411D', ?, ?)`).run(req.user.id, label.slice(0, 12), sort, new Date().toISOString());
        row = owned('ledgers', Number(info.lastInsertRowid), req.user.id);
      }
      return row;
    },
    account(name) {
      const label = name || '现金';
      let row = db.prepare(`SELECT * FROM accounts WHERE user_id=? AND name=?`).get(req.user.id, label);
      if (!row) {
        const sort = db.prepare(`SELECT COALESCE(MAX(sort), 0) + 1 AS n FROM accounts WHERE user_id=?`).get(req.user.id).n;
        const info = db.prepare(`INSERT INTO accounts (user_id, name, type, icon, initial_cents, sort) VALUES (?, ?, 'ewallet', '💳', 0, ?)`).run(req.user.id, label.slice(0, 16), sort);
        row = owned('accounts', Number(info.lastInsertRowid), req.user.id);
      }
      return row;
    },
    category(name, kind) {
      const label = name || (kind === 'income' ? '其他收入' : '其他');
      let row = db.prepare(`SELECT * FROM categories WHERE user_id=? AND kind=? AND name=?`).get(req.user.id, kind, label);
      if (!row) {
        const sort = db.prepare(`SELECT COALESCE(MAX(sort), 0) + 1 AS n FROM categories WHERE user_id=? AND kind=?`).get(req.user.id, kind).n;
        const info = db.prepare(`INSERT INTO categories (user_id, name, kind, icon, color, sort, custom) VALUES (?, ?, ?, '📝', '#8A7E74', ?, 1)`).run(req.user.id, label.slice(0, 8), kind, sort);
        row = owned('categories', Number(info.lastInsertRowid), req.user.id);
      }
      return row;
    },
  };
  const insert = db.prepare(`
    INSERT INTO transactions (user_id, ledger_id, category_id, account_id, to_account_id, kind, amount_cents, note, tags, occurred_on, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  db.exec('BEGIN');
  try {
    for (let i = start; i < table.length && i < start + 2000; i += 1) {
      const [date, type, category, amount, account, toAccount, ledger, note, tags] = table[i];
      const kind = kindMap[type];
      const cents = yuanToCents(amount || '');
      if (!kind || !isDate(date) || !cents) {
        errors.push(`第 ${i + 1} 行没认出来`);
        continue;
      }
      const ledgerRow = findOrCreate.ledger(ledger);
      const accountRow = findOrCreate.account(account);
      let categoryId = null;
      let toId = null;
      if (kind === 'transfer') {
        if (!toAccount) {
          errors.push(`第 ${i + 1} 行缺转入账户`);
          continue;
        }
        toId = findOrCreate.account(toAccount).id;
        if (toId === accountRow.id) {
          errors.push(`第 ${i + 1} 行转入转出是同一个账户`);
          continue;
        }
      } else {
        categoryId = findOrCreate.category(category, kind).id;
      }
      insert.run(req.user.id, ledgerRow.id, categoryId, accountRow.id, toId, kind, cents, String(note || '').slice(0, 100), normTags(tags || ''), date, new Date().toISOString());
      created += 1;
    }
    db.exec('COMMIT');
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
  res.json({ created, skipped: errors.length, errors: errors.slice(0, 8) });
}));

app.get('/api/admin/overview', auth, wrap((req, res) => {
  requireAdmin(req);
  const users = db.prepare(`SELECT id, username, nickname, is_admin FROM users ORDER BY id`).all()
    .map((row) => ({ id: row.id, username: row.username, nickname: row.nickname, isAdmin: Boolean(row.is_admin) }));
  const ledgers = db.prepare(`
    SELECT l.id, l.name, l.icon, u.username AS owner
    FROM ledgers l JOIN users u ON u.id = l.user_id
    ORDER BY l.id
  `).all();
  const permissions = db.prepare(`SELECT user_id AS userId, ledger_id AS ledgerId, role FROM ledger_permissions`).all();
  res.json({ users, ledgers, permissions });
}));

app.post('/api/admin/users', auth, wrap((req, res) => {
  requireAdmin(req);
  const username = String(req.body?.username || '').trim();
  const password = String(req.body?.password || '');
  const nickname = String(req.body?.nickname || username).trim().slice(0, 20) || username;
  if (!/^[\w\u4e00-\u9fa5]{2,20}$/.test(username)) throw new HttpError(400, '用户名用 2 到 20 位中文、字母或数字');
  if (password.length < 6 || password.length > 64) throw new HttpError(400, '密码至少 6 位');
  if (db.prepare(`SELECT id FROM users WHERE username=?`).get(username)) throw new HttpError(409, '这个用户名已经有人用了');
  const userId = createUser(username, password, nickname);
  const user = db.prepare(`SELECT id, username, nickname, is_admin FROM users WHERE id=?`).get(userId);
  res.json(publicUser(user));
}));

app.patch('/api/admin/users/:id', auth, wrap((req, res) => {
  requireAdmin(req);
  const user = db.prepare(`SELECT id FROM users WHERE id=?`).get(Number(req.params.id));
  if (!user) throw new HttpError(404, '没有这个账号');
  const password = String(req.body?.password || '');
  if (password.length < 6 || password.length > 64) throw new HttpError(400, '密码至少 6 位');
  db.prepare(`UPDATE users SET password_hash=? WHERE id=?`).run(hashPassword(password), user.id);
  res.json({ ok: true });
}));

app.put('/api/admin/permissions', auth, wrap((req, res) => {
  requireAdmin(req);
  const ledger = db.prepare(`SELECT id, user_id FROM ledgers WHERE id=?`).get(Number(req.body?.ledgerId));
  const user = db.prepare(`SELECT id FROM users WHERE id=?`).get(Number(req.body?.userId));
  if (!ledger || !user) throw new HttpError(400, '账本或账号不对');
  if (ledger.user_id === user.id) throw new HttpError(400, '账本主人本来就能改');
  const role = req.body?.role || '';
  if (role !== 'viewer' && role !== 'editor' && role !== '') throw new HttpError(400, '权限只能是只读、可编辑或取消');
  if (!role) {
    db.prepare(`DELETE FROM ledger_permissions WHERE user_id=? AND ledger_id=?`).run(user.id, ledger.id);
  } else {
    db.prepare(`
      INSERT INTO ledger_permissions (user_id, ledger_id, role) VALUES (?, ?, ?)
      ON CONFLICT(user_id, ledger_id) DO UPDATE SET role=excluded.role
    `).run(user.id, ledger.id, role);
  }
  res.json({ ok: true });
}));

app.use('/api', (req, res) => {
  res.status(404).json({ error: '没有这个接口' });
});

const dist = path.join(root, 'dist');
if (process.env.NODE_ENV === 'production' && fs.existsSync(dist)) {
  app.use(express.static(dist));
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api')) return next();
    res.sendFile(path.join(dist, 'index.html'));
  });
}

app.use((error, req, res, next) => {
  if (error?.type === 'entity.parse.failed') {
    res.status(400).json({ error: '数据格式不对' });
    return;
  }
  next(error);
});

if (process.env.NODE_ENV !== 'production') ensureDemo();
app.listen(PORT, HOST, () => {
  console.log(`圆圆记账 API http://${HOST}:${PORT}`);
});
