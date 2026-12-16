export function pad(n) {
  return String(n).padStart(2, '0');
}

export function fmtDate(d) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function todayStr() {
  return fmtDate(new Date());
}

export function money(cents) {
  const n = Number(cents || 0) / 100;
  return n.toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

export function shortMoney(cents) {
  const yuan = Math.abs(Number(cents || 0)) / 100;
  if (yuan >= 10000) return `${(yuan / 10000).toFixed(yuan >= 100000 ? 0 : 1)}万`;
  if (yuan >= 100) return String(Math.round(yuan));
  return yuan.toFixed(yuan % 1 === 0 ? 0 : 1);
}

export function monthLabel(month) {
  const [y, m] = month.split('-');
  return `${y}年${Number(m)}月`;
}

export function shiftMonth(month, delta) {
  const [y, m] = month.split('-').map(Number);
  const d = new Date(y, m - 1 + delta, 1);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
}

export function weekday(dateStr) {
  const d = new Date(`${dateStr}T00:00:00`);
  return `周${'日一二三四五六'[d.getDay()]}`;
}

export function prettyDate(dateStr) {
  const [, m, d] = dateStr.split('-');
  return `${Number(m)}月${Number(d)}日 ${weekday(dateStr)}`;
}

export function monthRange(month) {
  const [y, m] = month.split('-').map(Number);
  const last = new Date(y, m, 0).getDate();
  return { from: `${month}-01`, to: `${month}-${pad(last)}` };
}

export function shiftAnchor(gran, anchor, delta) {
  const d = new Date(`${anchor}T00:00:00`);
  if (gran === 'week') d.setDate(d.getDate() + delta * 7);
  else if (gran === 'year') d.setFullYear(d.getFullYear() + delta);
  else d.setMonth(d.getMonth() + delta, 1);
  return fmtDate(d);
}

export function rangeOf(gran, anchor) {
  const d = new Date(`${anchor}T00:00:00`);
  if (gran === 'week') {
    const day = (d.getDay() + 6) % 7;
    const start = new Date(d);
    start.setDate(d.getDate() - day);
    const end = new Date(start);
    end.setDate(start.getDate() + 6);
    return { from: fmtDate(start), to: fmtDate(end), label: `${start.getMonth() + 1}月${start.getDate()}日 – ${end.getMonth() + 1}月${end.getDate()}日` };
  }
  if (gran === 'year') {
    const y = d.getFullYear();
    return { from: `${y}-01-01`, to: `${y}-12-31`, label: `${y}年` };
  }
  const month = fmtDate(d).slice(0, 7);
  return { ...monthRange(month), label: monthLabel(month) };
}

export function evalAmountToCents(expr) {
  const clean = String(expr || '').trim().replace(/[^\d.+-]/g, '');
  if (!clean || !/\d/.test(clean)) return null;
  const parts = clean.split(/([+-])/);
  let total = 0;
  let sign = 1;
  let seen = false;
  for (const part of parts) {
    if (part === '+') {
      sign = 1;
      continue;
    }
    if (part === '-') {
      sign = -1;
      continue;
    }
    if (part === '' || part === '.') return null;
    if (!/^\d+(\.\d{0,2})?$/.test(part)) return null;
    const [a, b = ''] = part.split('.');
    const cents = Number(a || 0) * 100 + Number((b + '00').slice(0, 2));
    total += sign * cents;
    seen = true;
  }
  if (!seen || !Number.isInteger(total) || total <= 0 || total > 999999999) return null;
  return total;
}

export function sumKind(list, kind) {
  return list.reduce((sum, row) => sum + (row.kind === kind ? row.amount_cents : 0), 0);
}

export function groupByDay(list) {
  const map = new Map();
  for (const row of list) {
    if (!map.has(row.occurred_on)) map.set(row.occurred_on, []);
    map.get(row.occurred_on).push(row);
  }
  return [...map.entries()];
}

export function streakFromDates(dates, today = todayStr()) {
  const set = new Set(dates);
  const cursor = new Date(`${today}T00:00:00`);
  if (!set.has(fmtDate(cursor))) cursor.setDate(cursor.getDate() - 1);
  let count = 0;
  while (set.has(fmtDate(cursor)) && count < 400) {
    count += 1;
    cursor.setDate(cursor.getDate() - 1);
  }
  return count;
}

export function eachDay(from, to) {
  const days = [];
  const cursor = new Date(`${from}T00:00:00`);
  const end = new Date(`${to}T00:00:00`);
  while (cursor <= end && days.length < 400) {
    days.push(fmtDate(cursor));
    cursor.setDate(cursor.getDate() + 1);
  }
  return days;
}

export function eachMonth(year) {
  return Array.from({ length: 12 }, (_, i) => `${year}-${pad(i + 1)}`);
}
