import { useEffect, useMemo, useState } from 'react';
import { api } from '../api';
import { eachDay, eachMonth, money, rangeOf, shiftAnchor, shortMoney, sumKind, todayStr } from '../format';
import { useBook } from '../store';
import { LedgerSelect, PageHead } from './ui';

export function Stats() {
  const { ledgerId, rev } = useBook();
  const [gran, setGran] = useState('month');
  const [anchor, setAnchor] = useState(todayStr());
  const [side, setSide] = useState('expense');
  const [rows, setRows] = useState([]);

  const range = rangeOf(gran, anchor);
  useEffect(() => {
    let alive = true;
    const params = new URLSearchParams({ from: range.from, to: range.to });
    if (ledgerId !== 'all') params.set('ledgerId', ledgerId);
    api(`/api/transactions?${params}`).then((list) => {
      if (alive) setRows(list);
    }).catch(() => {
      if (alive) setRows([]);
    });
    return () => { alive = false; };
  }, [range.from, range.to, ledgerId, rev]);

  const expense = sumKind(rows, 'expense');
  const income = sumKind(rows, 'income');
  const categories = useMemo(() => {
    const map = new Map();
    for (const row of rows) {
      if (row.kind !== side) continue;
      const key = row.category_id || 'none';
      const prev = map.get(key) || { name: row.category_name || '未分类', icon: row.category_icon || '·', color: row.category_color || '#8A7E74', amount: 0, count: 0 };
      prev.amount += row.amount_cents;
      prev.count += 1;
      map.set(key, prev);
    }
    return [...map.values()].sort((a, b) => b.amount - a.amount);
  }, [rows, side]);

  const total = side === 'expense' ? expense : income;
  let cursor = 0;
  const gradient = categories.length && total
    ? categories.map((item) => {
        const start = cursor / total * 360;
        cursor += item.amount;
        const end = cursor / total * 360;
        return `${item.color} ${start}deg ${end}deg`;
      }).join(', ')
    : '#F3E6DC 0deg 360deg';

  const bars = useMemo(() => {
    if (gran === 'year') {
      const year = anchor.slice(0, 4);
      return eachMonth(year).map((month) => ({
        key: month,
        label: `${Number(month.slice(5))}月`,
        expense: sumKind(rows.filter((row) => row.occurred_on.startsWith(month)), 'expense'),
        income: sumKind(rows.filter((row) => row.occurred_on.startsWith(month)), 'income'),
      }));
    }
    return eachDay(range.from, range.to).map((day) => ({
      key: day,
      label: gran === 'week' ? '周' + '一二三四五六日'[(new Date(`${day}T00:00:00`).getDay() + 6) % 7] : String(Number(day.slice(8))),
      expense: sumKind(rows.filter((row) => row.occurred_on === day), 'expense'),
      income: sumKind(rows.filter((row) => row.occurred_on === day), 'income'),
    }));
  }, [gran, anchor, range.from, range.to, rows]);
  const maxBar = Math.max(1, ...bars.map((bar) => Math.max(bar.expense, bar.income)));

  return (
    <div className="page stats-page">
      <PageHead title="图表" eyebrow="收支往哪走">
        <LedgerSelect />
      </PageHead>
      <div className="period-row">
        <div className="seg">
          {[['week', '周'], ['month', '月'], ['year', '年']].map(([value, label]) => (
            <button type="button" key={value} className={gran === value ? 'on' : ''} onClick={() => setGran(value)}>{label}</button>
          ))}
        </div>
        <div className="month-step">
          <button type="button" onClick={() => setAnchor(shiftAnchor(gran, anchor, -1))} aria-label="上一期">‹</button>
          <span>{range.label}</span>
          <button type="button" onClick={() => setAnchor(shiftAnchor(gran, anchor, 1))} aria-label="下一期">›</button>
        </div>
      </div>
      <section className="summary">
        <div><span>支出</span><strong className="money-out">{money(expense)}</strong></div>
        <div><span>收入</span><strong className="money-in">{money(income)}</strong></div>
        <div><span>结余</span><strong>{money(income - expense)}</strong></div>
      </section>
      <div className="stats-grid">
        <section className="card">
          <div className="card-title">
            <h2>分类占比</h2>
            <div className="seg">
              <button type="button" className={side === 'expense' ? 'on' : ''} onClick={() => setSide('expense')}>支出</button>
              <button type="button" className={side === 'income' ? 'on' : ''} onClick={() => setSide('income')}>收入</button>
            </div>
          </div>
          <div className="pie-wrap">
            <div className="pie" style={{ background: `conic-gradient(${gradient})` }}>
              <div className="pie-hole"><strong>{money(total)}</strong><span>{side === 'expense' ? '支出' : '收入'}</span></div>
            </div>
            <ul className="legend">
              {categories.length ? categories.map((item) => (
                <li key={item.name}>
                  <i style={{ background: item.color }} />
                  <span>{item.icon} {item.name}</span>
                  <b>{Math.round(item.amount / total * 100)}%</b>
                  <em>{money(item.amount)}</em>
                </li>
              )) : <li className="empty">这段时间没有{side === 'expense' ? '支出' : '收入'}。</li>}
            </ul>
          </div>
        </section>
        <section className="card">
          <h2>趋势</h2>
          <div className="bars" style={{ '--cols': bars.length }}>
            {bars.map((bar) => (
              <div className="bar-col" key={bar.key} title={`支出 ${money(bar.expense)} / 收入 ${money(bar.income)}`}>
                <div className="bar-stack">
                  <i className="in" style={{ height: bar.income ? `${Math.max(bar.income / maxBar * 100, 8)}%` : '0%' }} />
                  <i className="out" style={{ height: bar.expense ? `${Math.max(bar.expense / maxBar * 100, 8)}%` : '0%' }} />
                </div>
                <span>{bar.label}</span>
              </div>
            ))}
          </div>
          <p className="fine bar-legend"><i className="swatch out" /> 支出 <i className="swatch in" /> 收入</p>
          {gran !== 'year' && expense > 0 ? <p className="fine">单日最高支出约 ¥{shortMoney(Math.max(...bars.map((bar) => bar.expense)))}</p> : null}
        </section>
      </div>
    </div>
  );
}
