import { useEffect, useState } from 'react';
import { api } from '../api';
import { evalAmountToCents, money, todayStr } from '../format';
import { useBook } from '../store';
import { Fold } from './ui';

const KEYS = ['1', '2', '3', '⌫', '4', '5', '6', '+', '7', '8', '9', '-', '.', '0'];

export function Composer({ variant = 'modal', initial, onSaved, onClose }) {
  const { ledgers, accounts, categories, ledgerId, flash } = useBook();
  const writable = ledgers.filter((ledger) => ledger.role !== 'viewer');
  const editing = Boolean(initial?.id);
  const [kind, setKind] = useState(initial?.kind || 'expense');
  const [expr, setExpr] = useState(initial?.amount_cents ? (initial.amount_cents / 100).toFixed(2) : '');
  const [categoryId, setCategoryId] = useState(initial?.category_id || null);
  const [accountId, setAccountId] = useState(initial?.account_id || Number(localStorage.getItem('yy-account')) || accounts[0]?.id);
  const [toAccountId, setToAccountId] = useState(initial?.to_account_id || accounts.find((item) => item.id !== accounts[0]?.id)?.id || null);
  const [pickedLedger, setPickedLedger] = useState(initial?.ledger_id || (ledgerId !== 'all' ? Number(ledgerId) : writable[0]?.id));
  const [occurredOn, setOccurredOn] = useState(initial?.occurred_on || todayStr());
  const [note, setNote] = useState(initial?.note || '');
  const [tags, setTags] = useState(initial?.tags ? String(initial.tags).replace(/,/g, ' ') : '');
  const [more, setMore] = useState(Boolean(editing || initial?.note));
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [narrow, setNarrow] = useState(() => window.matchMedia('(max-width: 799px)').matches);
  const [say, setSay] = useState('');
  const [sayError, setSayError] = useState('');
  const [saying, setSaying] = useState(false);
  const [draftItems, setDraftItems] = useState(null);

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
    const preferred = ledgerId !== 'all' ? Number(ledgerId) : Number(pickedLedger);
    const next = writable.some((item) => item.id === preferred) ? preferred : writable[0]?.id;
    if (next && next !== Number(pickedLedger)) setPickedLedger(next);
  }, [ledgerId, writable, pickedLedger, initial]);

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

  async function parseSay() {
    const content = say.trim();
    if (!content || saying) return;
    setSaying(true);
    setSayError('');
    try {
      const result = await api('/api/parse', { method: 'POST', body: { text: content, today: todayStr() } });
      if (result.error) {
        setDraftItems(null);
        setSayError(result.error);
      } else {
        setDraftItems(result.items.map((item) => ({ ...item })));
        setSay('');
      }
    } catch (err) {
      setSayError(err.message);
    } finally {
      setSaying(false);
    }
  }

  function updateDraft(index, patch) {
    setDraftItems((items) => items.map((item, itemIndex) => (itemIndex === index ? { ...item, ...patch } : item)));
  }

  async function commitSay() {
    const ledger = writable.find((item) => item.id === Number(pickedLedger));
    if (!ledger || !accountId || !draftItems?.length) {
      setSayError('先准备好账本和账户');
      return;
    }
    setSaying(true);
    setSayError('');
    try {
      for (const item of draftItems) {
        await api('/api/transactions', {
          method: 'POST',
          body: {
            kind: item.kind,
            amountCents: Number(item.amountCents),
            categoryId: Number(item.categoryId),
            accountId: Number(accountId),
            ledgerId: ledger.id,
            note: item.note || '',
            tags: '',
            occurredOn: item.occurredOn,
          },
        });
      }
      const count = draftItems.length;
      setDraftItems(null);
      flash(`记下 ${count} 笔`);
      onSaved?.();
    } catch (err) {
      setSayError(err.message);
    } finally {
      setSaying(false);
    }
  }

  function append(ch) {
    setExpr((prev) => {
      if (ch === '⌫') return prev.slice(0, -1);
      if (ch === '.' && prev.split(/[+-]/).pop().includes('.')) return prev;
      if (prev.length >= 18) return prev;
      return `${prev}${ch}`;
    });
  }

  async function save(keepOpen) {
    const book = writable.find((item) => item.id === Number(pickedLedger));
    if (!book) {
      setError('这本账你只能看');
      return;
    }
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
      {editing ? null : (
        <div className="say-box">
          <div className="say-row">
            <input
              value={say}
              onChange={(event) => setSay(event.target.value)}
              placeholder="午饭 32 地铁 6"
              aria-label="说一笔账"
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  event.preventDefault();
                  parseSay();
                }
              }}
            />
            <button type="button" className="btn btn-primary" disabled={saying || !say.trim()} onClick={parseSay}>发送</button>
          </div>
          {sayError ? <p className="form-error">{sayError}</p> : null}
          <Fold open={!!draftItems}>
            {draftItems ? (
            <div className="parse-list">
              {draftItems.map((item, index) => (
                <div key={`${item.occurredOn}-${index}`} className="parse-card">
                  <div>
                    <strong>{item.kind === 'income' ? '收入' : '支出'} ¥{money(item.amountCents)}</strong>
                    <small>{item.occurredOn}{item.note ? ` · ${item.note}` : ''}{item.guessed ? ' · 我猜的' : ''}</small>
                  </div>
                  <select
                    aria-label="分类"
                    value={item.categoryId}
                    onChange={(event) => {
                      const category = categories.find((row) => row.id === Number(event.target.value));
                      updateDraft(index, { categoryId: category.id, categoryName: category.name, kind: category.kind, guessed: false });
                    }}
                  >
                    {categories.filter((row) => row.kind === item.kind).map((row) => (
                      <option key={row.id} value={row.id}>{row.icon} {row.name}</option>
                    ))}
                  </select>
                </div>
              ))}
              <button type="button" className="btn btn-primary" disabled={saying} onClick={commitSay}>记入</button>
            </div>
            ) : null}
          </Fold>
        </div>
      )}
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
      <div className="pick-row">
        <label className="composer-field">
          账本
          <select aria-label="账本" value={pickedLedger || ''} onChange={(event) => setPickedLedger(Number(event.target.value))}>
            {writable.map((ledger) => <option key={ledger.id} value={ledger.id}>{ledger.icon} {ledger.name}{ledger.role === 'admin' ? ' · 管理' : ''}</option>)}
          </select>
        </label>
        {kind === 'transfer' ? null : (
          <label className="composer-field">
            分类
            <select aria-label="分类" value={categoryId || ''} onChange={(event) => setCategoryId(Number(event.target.value))}>
              {cats.map((item) => <option key={item.id} value={item.id}>{item.icon} {item.name}</option>)}
            </select>
          </label>
        )}
      </div>
      {kind === 'transfer' ? (
        <div className="stack">
          <p className="field-label">从</p>
          <AccountChips accounts={accounts} value={accountId} onChange={setAccountId} />
          <p className="field-label">到</p>
          <AccountChips accounts={accounts} value={toAccountId} onChange={setToAccountId} />
        </div>
      ) : null}
      <div className="account-line">
        {kind !== 'transfer' ? <AccountChips accounts={accounts} value={accountId} onChange={setAccountId} /> : null}
      </div>
      <button type="button" className="text-btn" onClick={() => setMore((value) => !value)}>{more ? '收起备注' : '日期、备注、标签'}</button>
      <Fold open={more}>
        <div className="more-grid">
          <label>
            日期
            <input type="date" value={occurredOn} onChange={(event) => setOccurredOn(event.target.value)} />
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
      </Fold>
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
