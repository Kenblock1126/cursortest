import { useEffect, useState } from 'react';
import { api } from '../api';
import { money, monthLabel, shiftMonth } from '../format';
import { useBook } from '../store';
import { PageHead } from './ui';

export function Budget() {
  const { ledgers, ledgerId, setLedgerId, categories, month, setMonth, tx, refresh, flash } = useBook();
  const initialLedger = ledgerId !== 'all' ? Number(ledgerId) : ledgers[0]?.id;
  const [picked, setPicked] = useState(initialLedger);
  const [rows, setRows] = useState([]);
  const [total, setTotal] = useState('');
  const [cats, setCats] = useState({});

  useEffect(() => { setPicked(initialLedger); }, [initialLedger]);

  useEffect(() => {
    if (!picked) return undefined;
    let alive = true;
    api(`/api/budgets?month=${month}&ledgerId=${picked}`).then((list) => {
      if (!alive) return;
      setRows(list);
      const overall = list.find((item) => item.category_id === 0);
      setTotal(overall ? (overall.amount_cents / 100).toFixed(2) : '');
      const next = {};
      for (const item of list) if (item.category_id) next[item.category_id] = (item.amount_cents / 100).toFixed(2);
      setCats(next);
    }).catch(() => {});
    return () => { alive = false; };
  }, [picked, month]);

  const expenseCats = categories.filter((item) => item.kind === 'expense');
  const spent = (categoryId) => tx
    .filter((row) => row.kind === 'expense' && String(row.ledger_id) === String(picked) && (!categoryId || row.category_id === categoryId))
    .reduce((sum, row) => sum + row.amount_cents, 0);

  async function save() {
    const jobs = [{ categoryId: 0, yuan: total }];
    for (const [id, yuan] of Object.entries(cats)) jobs.push({ categoryId: Number(id), yuan });
    try {
      for (const job of jobs) {
        const amountCents = job.yuan === '' ? 0 : Math.round(Number(job.yuan) * 100);
        if (!Number.isInteger(amountCents) || amountCents < 0) throw new Error('预算金额不对');
        await api('/api/budgets', { method: 'PUT', body: { month, ledgerId: picked, categoryId: job.categoryId, amountCents } });
      }
      flash('预算记下了');
      refresh();
    } catch (error) {
      flash(error.message);
    }
  }

  return (
    <div className="page">
      <PageHead title="预算" eyebrow="给这个月划一条线">
        <select aria-label="预算账本" value={picked || ''} onChange={(event) => { setPicked(Number(event.target.value)); setLedgerId(event.target.value); }}>
          {ledgers.map((ledger) => <option key={ledger.id} value={ledger.id}>{ledger.icon} {ledger.name}</option>)}
        </select>
        <div className="month-step">
          <button type="button" onClick={() => setMonth(shiftMonth(month, -1))} aria-label="上个月">‹</button>
          <span>{monthLabel(month)}</span>
          <button type="button" onClick={() => setMonth(shiftMonth(month, 1))} aria-label="下个月">›</button>
        </div>
      </PageHead>
      <section className="card">
        <label className="budget-total">本月总预算
          <input inputMode="decimal" value={total} placeholder="比如 6000" onChange={(event) => setTotal(event.target.value)} />
        </label>
        {total ? <BudgetMeter spent={spent(0)} budget={Math.round(Number(total) * 100) || 0} /> : null}
      </section>
      <section className="card">
        <h2>分类预算</h2>
        <ul className="budget-list">
          {expenseCats.map((item) => {
            const budget = Math.round(Number(cats[item.id] || 0) * 100) || 0;
            const used = spent(item.id);
            return (
              <li key={item.id}>
                <div className="budget-line">
                  <span>{item.icon} {item.name}</span>
                  <input inputMode="decimal" aria-label={`${item.name}预算`} value={cats[item.id] || ''} placeholder="不设" onChange={(event) => setCats((prev) => ({ ...prev, [item.id]: event.target.value }))} />
                </div>
                {budget > 0 ? <BudgetMeter spent={used} budget={budget} /> : <p className="fine">已花 ¥{money(used)}</p>}
              </li>
            );
          })}
        </ul>
        <button type="button" className="btn btn-primary" onClick={save}>保存预算</button>
      </section>
      {rows ? null : null}
    </div>
  );
}

function BudgetMeter({ spent, budget }) {
  const ratio = budget ? Math.min(spent / budget, 1) : 0;
  const over = spent > budget;
  return (
    <div className="budget-strip flat">
      <div className="budget-copy">
        <span>{over ? `超出 ¥${money(spent - budget)}` : `剩余 ¥${money(budget - spent)}`}</span>
        <span>¥{money(spent)} / ¥{money(budget)}</span>
      </div>
      <div className="bar"><i style={{ width: `${ratio * 100}%` }} className={over ? 'over' : ''} /></div>
    </div>
  );
}
