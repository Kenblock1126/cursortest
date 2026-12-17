import { useEffect, useMemo, useState } from 'react';
import { api } from '../api';
import { groupByDay, money, prettyDate, shiftMonth, streakFromDates, sumKind, todayStr } from '../format';
import { useBook } from '../store';
import { Pet } from './Pet';
import { Confirm, Fold, LedgerSelect, Overlay, PageHead } from './ui';

const FILTERS = [
  ['all', '全部'],
  ['expense', '支出'],
  ['income', '收入'],
  ['transfer', '转账'],
];

export function Home({ onOpen }) {
  const { tx, budgets, month, setMonth, ledgerId, ledgers, recentDates, loading, refresh } = useBook();
  const [filter, setFilter] = useState('all');
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(null);
  const [confirming, setConfirming] = useState(false);
  const [openDays, setOpenDays] = useState([]);

  useEffect(() => {
    setOpenDays([]);
  }, [month]);

  const filtered = useMemo(() => tx.filter((row) => {
    if (filter !== 'all' && row.kind !== filter) return false;
    if (!query.trim()) return true;
    const hay = `${row.note} ${row.category_name || ''} ${row.account_name} ${row.tags} ${row.ledger_name}`.toLowerCase();
    return hay.includes(query.trim().toLowerCase());
  }), [tx, filter, query]);

  const expense = sumKind(tx, 'expense');
  const income = sumKind(tx, 'income');
  const groups = groupByDay(filtered);
  const today = todayStr();
  const receiptDay = tx.some((row) => row.occurred_on === today) ? today : (tx.find((row) => row.kind !== 'transfer')?.occurred_on || today);
  const receiptRows = tx.filter((row) => row.occurred_on === receiptDay && row.kind !== 'transfer');
  const totals = budgets.filter((item) => item.category_id === 0);
  const budgetLedgerIds = new Set(totals.map((item) => item.ledger_id));
  const budgetCents = totals.reduce((sum, item) => sum + item.amount_cents, 0);
  const spentForBudget = tx
    .filter((row) => row.kind === 'expense' && (ledgerId !== 'all' || budgetLedgerIds.has(row.ledger_id)))
    .reduce((sum, row) => sum + row.amount_cents, 0);
  const ratio = budgetCents ? Math.min(spentForBudget / budgetCents, 1) : 0;
  const over = budgetCents && spentForBudget > budgetCents;
  const spentByCat = {};
  for (const row of tx) {
    if (row.kind !== 'expense') continue;
    const key = `${row.ledger_id}:${row.category_id}`;
    spentByCat[key] = (spentByCat[key] || 0) + row.amount_cents;
  }
  const overs = budgets.filter((item) => item.category_id && spentByCat[`${item.ledger_id}:${item.category_id}`] > item.amount_cents);
  const recordedToday = recentDates.includes(today);
  const streak = streakFromDates(recentDates, today);
  const viewingNow = month === today.slice(0, 7);
  let say = '翻一翻这个月的账。';
  if (!viewingNow) say = '在看以前的月份，记一笔会落在今天。';
  else if (over) say = '这个月预算有点紧，去图表里看看都花在哪。';
  else if (recordedToday) say = streak > 1 ? `连续记了 ${streak} 天，今天这页我收下了。` : '今天的账我收下了。';
  else say = '今天还没记账。记一笔，我就把小票印出来。';
  const mood = over ? 'worry' : recordedToday ? 'happy' : 'idle';
  const ledgerName = ledgerId === 'all' ? '全部账本' : (ledgers.find((item) => String(item.id) === String(ledgerId))?.name || '账本');

  async function remove() {
    await api(`/api/transactions/${active.id}`, { method: 'DELETE' });
    setConfirming(false);
    setActive(null);
    refresh();
  }

  return (
    <div className="page">
      <PageHead title="明细" eyebrow={ledgerName}>
        <LedgerSelect />
        <div className="month-step">
          <button type="button" onClick={() => setMonth(shiftMonth(month, -1))} aria-label="上个月">‹</button>
          <span>{month.replace('-', '年')}月</span>
          <button type="button" onClick={() => setMonth(shiftMonth(month, 1))} aria-label="下个月">›</button>
        </div>
      </PageHead>

      <section className="summary">
        <div>
          <span>支出</span>
          <strong className="money-out">{money(expense)}</strong>
        </div>
        <div>
          <span>收入</span>
          <strong className="money-in">{money(income)}</strong>
        </div>
        <div>
          <span>结余</span>
          <strong>{money(income - expense)}</strong>
        </div>
      </section>

      {budgetCents ? (
        <section className="budget-strip">
          <div className="budget-copy">
            <span>{over ? `超出预算 ¥${money(spentForBudget - budgetCents)}` : `预算还剩 ¥${money(budgetCents - spentForBudget)}`}</span>
            <span>¥{money(spentForBudget)} / ¥{money(budgetCents)}</span>
          </div>
          <div className="bar"><i style={{ width: `${ratio * 100}%` }} className={over ? 'over' : ''} /></div>
          {overs.slice(0, 2).map((item) => (
            <p key={item.id} className="over-line">{item.category_icon} {item.category_name}{ledgerId === 'all' ? ` · ${item.ledger_name}` : ''} 超出了</p>
          ))}
        </section>
      ) : null}

      <Pet mood={mood} say={say} />
      <div className="home-grid">
        <div>
          <div className="toolbar">
            <div className="seg">
              {FILTERS.map(([value, label]) => (
                <button type="button" key={value} className={filter === value ? 'on' : ''} onClick={() => setFilter(value)}>{label}</button>
              ))}
            </div>
            <input id="search" className="search" value={query} placeholder="搜这个月的备注、分类、账户" onChange={(event) => {
              const next = event.target.value;
              setQuery(next);
              if (!next.trim()) setOpenDays([]);
            }} />
          </div>
          {loading && !tx.length ? <p className="empty">正在把这个月的账翻出来…</p> : null}
          {!loading && !groups.length ? <p className="empty">{query ? '没有符合的账单。' : '这个月还是空白的。记第一笔吧。'}</p> : null}
          {groups.map(([day, rows]) => {
            const open = Boolean(query.trim()) || openDays.includes(day);
            return (
            <section key={day} className="day-card">
              <header className={open ? 'open' : ''}>
                <button
                  type="button"
                  className="day-toggle"
                  aria-expanded={open}
                  onClick={() => setOpenDays((days) => (days.includes(day) ? days.filter((item) => item !== day) : [...days, day]))}
                >
                  <strong>{prettyDate(day)}</strong>
                  <span>
                    {sumKind(rows, 'expense') ? <em className="money-out">支 {money(sumKind(rows, 'expense'))}</em> : null}
                    {sumKind(rows, 'income') ? <em className="money-in">收 {money(sumKind(rows, 'income'))}</em> : null}
                  </span>
                </button>
              </header>
              <Fold open={open}>
                <ul>
                  {rows.map((row) => (
                    <li key={row.id}>
                      <button type="button" className="tx" onClick={() => setActive(row)}>
                        <span className="tx-icon" style={{ background: row.category_color ? `${row.category_color}22` : '#F6EFE6' }}>
                          {row.kind === 'transfer' ? '↔' : row.category_icon}
                        </span>
                        <span className="tx-main">
                          <strong>{row.note || row.category_name || '转账'}</strong>
                          <small>
                            {row.kind === 'transfer'
                              ? `${row.account_name} → ${row.to_account_name}`
                              : `${row.category_name} · ${row.account_icon} ${row.account_name}`}
                            {ledgerId === 'all' ? ` · ${row.ledger_icon}${row.ledger_name}` : ''}
                            {row.tags ? ` · ${row.tags.split(',').map((tag) => `#${tag}`).join(' ')}` : ''}
                          </small>
                        </span>
                        <span className={row.kind === 'income' ? 'money-in' : row.kind === 'expense' ? 'money-out' : ''}>
                          {row.kind === 'income' ? '+' : row.kind === 'expense' ? '-' : ''}{money(row.amount_cents)}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              </Fold>
            </section>
            );
          })}
        </div>
        <Receipt day={receiptDay} rows={receiptRows} isToday={receiptDay === today} />
      </div>

      <Overlay open={!!active} onClose={() => setActive(null)} variant="dialog" label="账单">
        {active ? (
          <>
            <div className="sheet-bar">
              <h3>{active.note || active.category_name || '转账'}</h3>
              <button type="button" className="icon-btn" onClick={() => setActive(null)} aria-label="关闭">×</button>
            </div>
            <p className="detail-amount">{active.kind === 'income' ? '+' : active.kind === 'expense' ? '-' : ''}{money(active.amount_cents)}</p>
            <ul className="detail-list">
              <li><span>日期</span><strong>{prettyDate(active.occurred_on)}</strong></li>
              <li><span>账本</span><strong>{active.ledger_icon} {active.ledger_name}</strong></li>
              <li><span>账户</span><strong>{active.kind === 'transfer' ? `${active.account_name} → ${active.to_account_name}` : active.account_name}</strong></li>
              {active.category_name ? <li><span>分类</span><strong>{active.category_icon} {active.category_name}</strong></li> : null}
              {active.tags ? <li><span>标签</span><strong>{active.tags}</strong></li> : null}
            </ul>
            <div className="row-end">
              <button type="button" className="btn btn-ghost" onClick={() => setConfirming(true)}>删除</button>
              <button type="button" className="btn btn-primary" onClick={() => { onOpen(active); setActive(null); }}>修改</button>
            </div>
          </>
        ) : null}
      </Overlay>
      <Confirm open={confirming} title="删掉这笔账？" body="删掉之后，账户余额也会一起改回来。" confirmLabel="删除" onClose={() => setConfirming(false)} onConfirm={remove} />
    </div>
  );
}

function Receipt({ day, rows, isToday }) {
  const expense = sumKind(rows, 'expense');
  const income = sumKind(rows, 'income');
  return (
    <aside className="receipt-col">
      <article className="receipt">
        <p className="receipt-brand">圆圆记账</p>
        <h2>{isToday ? '今日小票' : '最近小票'}</h2>
        <p className="receipt-date">{prettyDate(day)}</p>
        <div className="receipt-dash" />
        {rows.length ? rows.map((row) => (
          <div className="receipt-line" key={row.id}>
            <span>{row.note || row.category_name}</span>
            <span>{row.category_name}</span>
            <span>{row.kind === 'income' ? '+' : ''}{money(row.amount_cents)}</span>
          </div>
        )) : <p className="receipt-empty">这一天还没有收支。</p>}
        <div className="receipt-dash" />
        <div className="receipt-line total">
          <span>支出</span><span /><span>{money(expense)}</span>
        </div>
        <div className="receipt-line total">
          <span>收入</span><span /><span>{money(income)}</span>
        </div>
        <p className="receipt-foot">记下了，才算数。</p>
      </article>
    </aside>
  );
}
