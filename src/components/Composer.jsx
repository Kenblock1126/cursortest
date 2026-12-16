import { useEffect, useState } from 'react';
import { api } from '../api';
import { evalAmountToCents, money, todayStr } from '../format';
import { useBook } from '../store';

const KEYS = ['1', '2', '3', '⌫', '4', '5', '6', '+', '7', '8', '9', '-', '.', '0'];

export function Composer({ variant = 'modal', initial, onSaved, onClose }) {
  const { ledgers, accounts, categories, ledgerId, flash } = useBook();
  const editing = Boolean(initial?.id);
  const [kind, setKind] = useState(initial?.kind || 'expense');
  const [expr, setExpr] = useState(initial?.amount_cents ? (initial.amount_cents / 100).toFixed(2) : '');
  const [categoryId, setCategoryId] = useState(initial?.category_id || null);
  const [accountId, setAccountId] = useState(initial?.account_id || Number(localStorage.getItem('yy-account')) || accounts[0]?.id);
  const [toAccountId, setToAccountId] = useState(initial?.to_account_id || accounts.find((item) => item.id !== accounts[0]?.id)?.id || null);
  const [pickedLedger, setPickedLedger] = useState(initial?.ledger_id || (ledgerId !== 'all' ? Number(ledgerId) : ledgers[0]?.id));
  const [occurredOn, setOccurredOn] = useState(initial?.occurred_on || todayStr());
  const [note, setNote] = useState(initial?.note || '');
  const [tags, setTags] = useState(initial?.tags ? String(initial.tags).replace(/,/g, ' ') : '');
  const [more, setMore] = useState(Boolean(editing || initial?.note));
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [narrow, setNarrow] = useState(() => window.matchMedia('(max-width: 799px)').matches);

  useEffect(() => {
    const mq = window.matchMedia('(max-width: 799px)');
    const update = () => setNarrow(mq.matches);
    mq.addEventListener('change', update);
    return () => mq.removeEventListener('change', update);
  }, []);

  const cats = categories.filter((item) => item.kind === kind);
  const cents = evalAmountToCents(expr);

  useEffect(() => {
    if (initial?.id) return;
    const next = ledgerId !== 'all'
      ? Number(ledgerId)
      : (ledgers.some((item) => item.id === Number(pickedLedger)) ? Number(pickedLedger) : ledgers[0]?.id);
    if (next && next !== Number(pickedLedger)) setPickedLedger(next);
  }, [ledgerId, ledgers, pickedLedger, initial]);

  useEffect(() => {
    if (initial?.id || !accounts.length) return;
    if (!accounts.some((item) => item.id === Number(accountId))) {
      const stored = Number(localStorage.getItem('yy-account'));
      const next = accounts.find((item) => item.id === stored) || accounts[0];
      setAccountId(next.id);
    }
    if (!accounts.some((item) => item.id === Number(toAccountId))) {
      const other = accounts.find((item) => item.id !== Number(accountId)) || accounts[0];
      setToAccountId(other.id);
    }
  }, [accounts, accountId, toAccountId, initial]);

  useEffect(() => {
    if (kind === 'transfer') return;
    const list = categories.filter((item) => item.kind === kind);
    if (list.some((item) => item.id === Number(categoryId))) return;
    const stored = Number(localStorage.getItem(`yy-cat-${kind}`));
    const next = list.find((item) => item.id === stored) || list[0];
    setCategoryId(next?.id ?? null);
  }, [kind, categories, categoryId]);

  function append(ch) {
    setExpr((prev) => {
      if (ch === '⌫') return prev.slice(0, -1);
      if (ch === '.' && prev.split(/[+-]/).pop().includes('.')) return prev;
      if (prev.length >= 18) return prev;
      return `${prev}${ch}`;
    });
  }

  async function save(keepOpen) {
    if (!cents) {
      setError('先输入大于 0 的金额');
      return;
    }
    if (kind !== 'transfer' && !categoryId) {
      setError('选一个分类');
      return;
    }
    if (kind === 'transfer' && Number(toAccountId) === Number(accountId)) {
      setError('转出和转入要是两个账户');
      return;
    }
    setSaving(true);
    setError('');
    try {
      const body = {
        kind,
        amountCents: cents,
        categoryId: kind === 'transfer' ? null : Number(categoryId),
        accountId: Number(accountId),
        toAccountId: kind === 'transfer' ? Number(toAccountId) : null,
        ledgerId: Number(pickedLedger),
        note,
        tags,
        occurredOn,
      };
      if (editing) await api(`/api/transactions/${initial.id}`, { method: 'PATCH', body });
      else await api('/api/transactions', { method: 'POST', body });
      localStorage.setItem('yy-account', String(accountId));
      if (kind !== 'transfer') localStorage.setItem(`yy-cat-${kind}`, String(categoryId));
      flash(editing ? '改好了' : '记下了');
      onSaved?.();
      if (keepOpen) {
        setExpr('');
        setNote('');
        setTags('');
      } else if (variant === 'dock') {
        setExpr('');
        setNote('');
        setTags('');
      } else onClose?.();
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  useEffect(() => {
    if (variant !== 'modal' || !narrow) return undefined;
    function onKey(event) {
      if (event.target.matches('input, textarea, select')) return;
      if (/^[0-9.+-]$/.test(event.key)) {
        event.preventDefault();
        append(event.key);
      } else if (event.key === 'Backspace') {
        event.preventDefault();
        append('⌫');
      } else if (event.key === 'Enter') {
        event.preventDefault();
        save(false);
      }
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const showMath = /[+-]/.test(expr) && cents;

  return (
    <form className={`composer composer-${variant}`} onSubmit={(event) => { event.preventDefault(); save(false); }}>
      {variant === 'dock' ? <h2>记一笔</h2> : null}
      <div className="seg">
        {[['expense', '支出'], ['income', '收入'], ['transfer', '转账']].map(([value, label]) => (
          <button type="button" key={value} className={kind === value ? 'on' : ''} onClick={() => setKind(value)}>{label}</button>
        ))}
      </div>
      {narrow ? (
        <div className="amount-display" aria-live="polite">{expr || '0'}</div>
      ) : (
        <input
          id={variant === 'dock' ? 'dock-amount' : undefined}
          className="amount-display"
          inputMode="decimal"
          placeholder="0"
          aria-label="金额"
          value={expr}
          onChange={(event) => setExpr(event.target.value.replace(/[^\d.+-]/g, '').slice(0, 18))}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.preventDefault();
              save(false);
            }
          }}
        />
      )}
      <p className="amount-hint">{showMath ? `等于 ¥${money(cents)}` : '可以直接输入，也可以写 12+8'}</p>
      <label className="ledger-inline">
        记入
        <select aria-label="记入账本" value={pickedLedger || ''} onChange={(event) => setPickedLedger(Number(event.target.value))}>
          {ledgers.map((ledger) => <option key={ledger.id} value={ledger.id}>{ledger.icon} {ledger.name}</option>)}
        </select>
      </label>
      {kind === 'transfer' ? (
        <div className="stack">
          <p className="field-label">从</p>
          <AccountChips accounts={accounts} value={accountId} onChange={setAccountId} />
          <p className="field-label">到</p>
          <AccountChips accounts={accounts} value={toAccountId} onChange={setToAccountId} />
        </div>
      ) : (
        <div className="cat-scroll">
          <div className="cat-grid">
            {cats.map((item) => (
              <button
                type="button"
                key={item.id}
                className={Number(categoryId) === item.id ? 'cat on' : 'cat'}
                onClick={() => setCategoryId(item.id)}
              >
                <span className="cat-icon" style={{ background: `${item.color}22` }}>{item.icon}</span>
                <span>{item.name}</span>
              </button>
            ))}
          </div>
        </div>
      )}
      <div className="account-line">
        {kind !== 'transfer' ? <AccountChips accounts={accounts} value={accountId} onChange={setAccountId} /> : null}
      </div>
      <button type="button" className="text-btn" onClick={() => setMore((value) => !value)}>{more ? '收起备注' : '日期、备注、标签'}</button>
      {more ? (
        <div className="more-grid">
          <label>
            日期
            <input type="date" value={occurredOn} onChange={(event) => setOccurredOn(event.target.value)} />
          </label>
          <label>
            账本
            <select value={pickedLedger || ''} onChange={(event) => setPickedLedger(Number(event.target.value))}>
              {ledgers.map((ledger) => <option key={ledger.id} value={ledger.id}>{ledger.icon} {ledger.name}</option>)}
            </select>
          </label>
          <label className="span-2">
            备注
            <input value={note} maxLength={100} placeholder="这笔记在哪了" onChange={(event) => setNote(event.target.value)} />
          </label>
          <label className="span-2">
            标签
            <input value={tags} placeholder="用空格分开，比如 通勤 报销" onChange={(event) => setTags(event.target.value)} />
          </label>
        </div>
      ) : null}
      {error ? <p className="form-error">{error}</p> : null}
      <div className="save-row">
        {editing ? null : <button type="button" className="btn btn-ghost" disabled={saving} onClick={() => save(true)}>再记一笔</button>}
        <button type="submit" className="btn btn-primary" disabled={saving}>{editing ? '保存修改' : '记好了'}</button>
      </div>
      <div className="keypad">
        {KEYS.map((key) => (
          <button type="button" key={key} className={key === '0' ? 'key key-wide' : 'key'} onClick={() => append(key)}>{key === '-' ? '−' : key}</button>
        ))}
      </div>
    </form>
  );
}

function AccountChips({ accounts, value, onChange }) {
  return (
    <div className="chips" role="listbox" aria-label="账户">
      {accounts.map((account) => (
        <button
          type="button"
          key={account.id}
          className={Number(value) === account.id ? 'chip on' : 'chip'}
          onClick={() => onChange(account.id)}
        >
          {account.icon} {account.name}
        </button>
      ))}
    </div>
  );
}
