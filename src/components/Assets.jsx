import { useEffect, useRef, useState } from 'react';
import { api } from '../api';
import { money } from '../format';
import { useBook } from '../store';
import { Overlay, PageHead } from './ui';

const TYPES = [
  ['cash', '现金'],
  ['ewallet', '电子钱包'],
  ['debit', '储蓄卡'],
  ['invest', '理财'],
  ['credit', '信用卡'],
];
const ICONS = ['💵', '💬', '💙', '🏦', '💳', '📈', '🧧', '🐷'];

export function Assets({ onOpen }) {
  const { accounts, net, refresh, flash } = useBook();
  const [editing, setEditing] = useState(null);
  const assets = accounts.filter((item) => item.type !== 'credit');
  const credits = accounts.filter((item) => item.type === 'credit');
  const assetSum = assets.reduce((sum, item) => sum + item.balance_cents, 0);
  const debt = credits.reduce((sum, item) => sum + item.balance_cents, 0);

  return (
    <div className="page">
      <PageHead title="资产" eyebrow="所有账本合在一起">
        <button type="button" className="btn btn-primary" onClick={() => onOpen({ kind: 'transfer' })}>转一笔</button>
      </PageHead>
      <section className="net-card">
        <span>净资产</span>
        <strong>{money(net)}</strong>
        <p>资金 ¥{money(assetSum)} · 信用卡欠款 ¥{money(debt)}</p>
      </section>
      <AccountGroup title="资金账户" accounts={assets} onEdit={setEditing} />
      <AccountGroup title="信用卡" accounts={credits} onEdit={setEditing} debt />
      <button type="button" className="btn btn-ghost wide" onClick={() => setEditing({ name: '', type: 'cash', icon: '💵', initialYuan: '' })}>添加账户</button>
      <AccountForm
        open={!!editing}
        initial={editing}
        onClose={() => setEditing(null)}
        onSaved={() => { setEditing(null); refresh(); flash('账户更新了'); }}
      />
    </div>
  );
}

function AccountGroup({ title, accounts, onEdit, debt }) {
  if (!accounts.length) return null;
  return (
    <section className="card">
      <h2>{title}</h2>
      <ul className="plain-list">
        {accounts.map((account) => (
          <li key={account.id}>
            <button type="button" className="asset-row" onClick={() => onEdit(account)}>
              <span className="tx-icon">{account.icon}</span>
              <span className="tx-main"><strong>{account.name}</strong><small>{TYPES.find((item) => item[0] === account.type)?.[1]}</small></span>
              <b className={debt && account.balance_cents > 0 ? 'money-out' : ''}>{debt && account.balance_cents > 0 ? `欠 ${money(account.balance_cents)}` : money(account.balance_cents)}</b>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

function AccountForm({ initial, open, onClose, onSaved }) {
  const kept = useRef(initial);
  if (initial) kept.current = initial;
  const data = kept.current;
  const creating = !data?.id;
  const [name, setName] = useState(data?.name || '');
  const [type, setType] = useState(data?.type || 'cash');
  const [icon, setIcon] = useState(data?.icon || '💵');
  const [yuan, setYuan] = useState(data?.balance_cents === undefined ? '' : ((data?.initial_cents || 0) / 100).toFixed(2));
  const [error, setError] = useState('');

  useEffect(() => {
    if (!initial) return;
    setName(initial.name || '');
    setType(initial.type || 'cash');
    setIcon(initial.icon || '💵');
    setYuan(initial.balance_cents === undefined ? '' : ((initial.initial_cents || 0) / 100).toFixed(2));
    setError('');
  }, [initial]);

  async function save(event) {
    event.preventDefault();
    const cents = Math.round(Number(yuan || 0) * 100);
    if (!name.trim() || !Number.isInteger(cents)) {
      setError('名称和初始余额都要填对');
      return;
    }
    try {
      if (creating) await api('/api/accounts', { method: 'POST', body: { name, type, icon, initialCents: cents } });
      else await api(`/api/accounts/${initial.id}`, { method: 'PATCH', body: { name, icon, initialCents: cents } });
      onSaved();
    } catch (err) {
      setError(err.message);
    }
  }

  async function remove() {
    try {
      await api(`/api/accounts/${initial.id}`, { method: 'DELETE' });
      onSaved();
    } catch (err) {
      setError(err.message);
    }
  }

  if (!data) return null;

  return (
    <Overlay open={open} onClose={onClose} variant="dialog" label={creating ? '新账户' : '编辑账户'}>
      <form className="dialog-form" onSubmit={save}>
        <h3>{creating ? '新账户' : '编辑账户'}</h3>
        <label>名称<input value={name} maxLength={16} onChange={(event) => setName(event.target.value)} /></label>
        {creating ? (
          <label>类型
            <select value={type} onChange={(event) => setType(event.target.value)}>
              {TYPES.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </label>
        ) : null}
        <div className="emoji-grid">
          {ICONS.map((item) => (
            <button type="button" key={item} className={icon === item ? 'on' : ''} onClick={() => setIcon(item)}>{item}</button>
          ))}
        </div>
        <label>初始余额<input inputMode="decimal" value={yuan} placeholder="0.00" onChange={(event) => setYuan(event.target.value)} /></label>
        <p className="fine">余额 = 初始余额 + 之后的收入、支出和转账。信用卡填目前欠款。</p>
        {error ? <p className="form-error">{error}</p> : null}
        <div className="row-end">
          {!creating ? <button type="button" className="btn btn-ghost" onClick={remove}>删除</button> : null}
          <button type="button" className="btn btn-ghost" onClick={onClose}>取消</button>
          <button className="btn btn-primary" type="submit">保存</button>
        </div>
      </form>
    </Overlay>
  );
}
