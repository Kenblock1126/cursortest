import { useEffect, useMemo, useState } from 'react';
import { api } from '../api';
import { money, monthLabel, prettyDate, shiftMonth, shortMoney, sumKind, todayStr } from '../format';
import { useBook } from '../store';
import { LedgerSelect, PageHead } from './ui';

function cellsOf(month) {
  const [year, mon] = month.split('-').map(Number);
  const padCount = (new Date(year, mon - 1, 1).getDay() + 6) % 7;
  const days = new Date(year, mon, 0).getDate();
  const cells = Array(padCount).fill(null);
  for (let day = 1; day <= days; day += 1) cells.push(`${month}-${String(day).padStart(2, '0')}`);
  while (cells.length % 7) cells.push(null);
  return cells;
}

export function CalendarView({ onOpen }) {
  const { ledgerId, rev, month: globalMonth } = useBook();
  const [month, setMonth] = useState(globalMonth);
  const [rows, setRows] = useState([]);
  const [selected, setSelected] = useState(todayStr());

  useEffect(() => {
    let alive = true;
    const params = new URLSearchParams({ month });
    if (ledgerId !== 'all') params.set('ledgerId', ledgerId);
    api(`/api/transactions?${params}`).then((list) => { if (alive) setRows(list); }).catch(() => { if (alive) setRows([]); });
    return () => { alive = false; };
  }, [month, ledgerId, rev]);

  const byDay = useMemo(() => {
    const map = new Map();
    for (const row of rows) {
      if (!map.has(row.occurred_on)) map.set(row.occurred_on, []);
      map.get(row.occurred_on).push(row);
    }
    return map;
  }, [rows]);
  const picked = byDay.get(selected) || [];
  const today = todayStr();

  return (
    <div className="page">
      <PageHead title="日历" eyebrow="哪天记了、哪天漏了">
        <LedgerSelect />
        <div className="month-step">
          <button type="button" onClick={() => setMonth(shiftMonth(month, -1))} aria-label="上个月">‹</button>
          <span>{monthLabel(month)}</span>
          <button type="button" onClick={() => setMonth(shiftMonth(month, 1))} aria-label="下个月">›</button>
        </div>
      </PageHead>
      <div className="cal-head">{['一', '二', '三', '四', '五', '六', '日'].map((label) => <span key={label}>{label}</span>)}</div>
      <div className="cal">
        {cellsOf(month).map((day, index) => {
          if (!day) return <div key={`e-${index}`} className="cal-cell empty" />;
          const list = byDay.get(day) || [];
          const spent = sumKind(list, 'expense');
          return (
            <button
              type="button"
              key={day}
              className={`cal-cell ${day === selected ? 'on' : ''} ${day === today ? 'today' : ''}`}
              onClick={() => setSelected(day)}
            >
              <strong>{Number(day.slice(8))}</strong>
              {spent ? <em>{shortMoney(spent)}</em> : list.length ? <em className="money-in">收</em> : null}
            </button>
          );
        })}
      </div>
      <section className="card day-detail">
        <header>
          <h2>{prettyDate(selected)}</h2>
          <button type="button" className="btn btn-primary" onClick={() => onOpen({ occurred_on: selected })}>补记一笔</button>
        </header>
        {picked.length ? (
          <ul className="plain-list">
            {picked.map((row) => (
              <li key={row.id}>
                <span>{row.kind === 'transfer' ? '↔' : row.category_icon} {row.note || row.category_name || '转账'}</span>
                <b className={row.kind === 'income' ? 'money-in' : row.kind === 'expense' ? 'money-out' : ''}>
                  {row.kind === 'income' ? '+' : row.kind === 'expense' ? '-' : ''}{money(row.amount_cents)}
                </b>
              </li>
            ))}
          </ul>
        ) : <p className="empty">这一天还没有账单。</p>}
      </section>
    </div>
  );
}
