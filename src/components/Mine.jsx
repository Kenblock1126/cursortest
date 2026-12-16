import { useState } from 'react';
import { api } from '../api';
import { useBook } from '../store';
import { Confirm, PageHead } from './ui';

const LEDGER_ICONS = ['🏠', '✈️', '🛠️', '💑', '🎁', '📚', '🐷', '🌿', '💼', '🎯'];
const CAT_ICONS = ['🍜', '☕', '🚌', '🛒', '🏠', '🎬', '💊', '📚', '🎁', '🐱', '📱', '✈️', '💇', '⚽', '🎮', '🍺', '📝', '💰', '🧧', '📈'];
const COLORS = ['#C2411D', '#E25B32', '#D98324', '#2E8B8B', '#3D7A9A', '#3E6B4F', '#7A5EA7', '#C4476A'];

export function Mine({ onNavigate }) {
  const book = useBook();
  const [nickname, setNickname] = useState(book.user.nickname);
  const [csv, setCsv] = useState('');
  const [confirm, setConfirm] = useState(null);

  async function saveNick(event) {
    event.preventDefault();
    try {
      await api('/api/me', { method: 'PATCH', body: { nickname } });
      book.flash('称呼改好了');
      book.refresh();
    } catch (error) {
      book.flash(error.message);
    }
  }

  async function logout() {
    await api('/api/auth/logout', { method: 'POST' });
    book.onLogout();
  }

  async function download() {
    const params = book.ledgerId === 'all' ? '' : `?ledgerId=${book.ledgerId}`;
    const res = await fetch(`/api/export${params}`, { credentials: 'include' });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      book.flash(data.error || '导出失败');
      return;
    }
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = '圆圆记账.csv';
    link.click();
    URL.revokeObjectURL(url);
  }

  async function upload(event) {
    event.preventDefault();
    try {
      const result = await api('/api/import', { method: 'POST', body: { csv } });
      book.flash(`导入 ${result.created} 笔${result.skipped ? `，跳过 ${result.skipped} 行` : ''}`);
      setCsv('');
      book.refresh();
    } catch (error) {
      book.flash(error.message);
    }
  }

  async function onFile(event) {
    const file = event.target.files?.[0];
    if (!file) return;
    setCsv(await file.text());
  }

  return (
    <div className="page">
      <PageHead title="我的" eyebrow={`@${book.user.username}`} />
      <section className="card phone-links">
        <h2>去看看</h2>
        <div className="link-grid">
          <button type="button" onClick={() => onNavigate('calendar')}>日历</button>
          <button type="button" onClick={() => onNavigate('budget')}>预算</button>
          <button type="button" onClick={() => onNavigate('chat')}>聊天记账</button>
        </div>
      </section>
      <section className="card">
        <h2>怎么称呼你</h2>
        <form className="inline-form" onSubmit={saveNick}>
          <input value={nickname} maxLength={20} onChange={(event) => setNickname(event.target.value)} />
          <button className="btn btn-primary" type="submit">保存</button>
        </form>
      </section>
      <LedgerManager confirm={setConfirm} />
      <CategoryManager />
      <section className="card">
        <h2>导入导出</h2>
        <p className="fine">表格列：日期,类型,分类,金额,账户,转入账户,账本,备注,标签。类型写支出、收入或转账。</p>
        <div className="row-end">
          <button type="button" className="btn btn-ghost" onClick={download}>导出{book.ledgerId === 'all' ? '全部' : '当前账本'}</button>
          <label className="btn btn-ghost file-btn">选择 CSV<input type="file" accept=".csv,text/csv" onChange={onFile} /></label>
        </div>
        <form onSubmit={upload}>
          <textarea value={csv} onChange={(event) => setCsv(event.target.value)} placeholder="也可以把表格贴在这里" rows={5} />
          <button className="btn btn-primary" type="submit">导入</button>
        </form>
      </section>
      <section className="card about">
        <h2>这本账放在哪</h2>
        <p>圆圆记账跑在浏览器里。同一账号在手机、平板和电脑打开，看到的是同一本账，数据记在你自己的服务上。</p>
        <button type="button" className="btn btn-ghost" onClick={logout}>退出登录</button>
      </section>
      {confirm}
    </div>
  );
}

function LedgerManager({ confirm }) {
  const { ledgers, refresh, flash } = useBook();
  const [draft, setDraft] = useState(null);

  async function save(event) {
    event.preventDefault();
    const body = { name: draft.name, icon: draft.icon, color: draft.color };
    try {
      if (draft.id) await api(`/api/ledgers/${draft.id}`, { method: 'PATCH', body });
      else await api('/api/ledgers', { method: 'POST', body });
      setDraft(null);
      refresh();
    } catch (error) {
      flash(error.message);
    }
  }

  function askRemove(ledger) {
    confirm(
      <Confirm
        title={`删除「${ledger.name}」？`}
        body="这本账里的账单和预算会一起删掉。"
        confirmLabel="删除账本"
        onClose={() => confirm(null)}
        onConfirm={async () => {
          try {
            await api(`/api/ledgers/${ledger.id}`, { method: 'DELETE' });
            confirm(null);
            refresh();
          } catch (error) {
            confirm(null);
            flash(error.message);
          }
        }}
      />,
    );
  }

  return (
    <section className="card">
      <div className="card-title">
        <h2>账本</h2>
        <button type="button" className="text-btn" onClick={() => setDraft({ name: '', icon: '📒', color: COLORS[0] })}>新建</button>
      </div>
      <ul className="plain-list">
        {ledgers.map((ledger) => (
          <li key={ledger.id}>
            <span><i className="dot" style={{ background: ledger.color }} /> {ledger.icon} {ledger.name}</span>
            <span className="row-end">
              <button type="button" className="text-btn" onClick={() => setDraft(ledger)}>编辑</button>
              <button type="button" className="text-btn" onClick={() => askRemove(ledger)}>删除</button>
            </span>
          </li>
        ))}
      </ul>
      {draft ? (
        <form className="stack" onSubmit={save}>
          <input value={draft.name} maxLength={12} placeholder="账本名称" onChange={(event) => setDraft({ ...draft, name: event.target.value })} />
          <div className="emoji-grid">
            {LEDGER_ICONS.map((icon) => <button type="button" key={icon} className={draft.icon === icon ? 'on' : ''} onClick={() => setDraft({ ...draft, icon })}>{icon}</button>)}
          </div>
          <div className="swatches">
            {COLORS.map((color) => <button type="button" key={color} className={draft.color === color ? 'on' : ''} style={{ background: color }} onClick={() => setDraft({ ...draft, color })} aria-label={color} />)}
          </div>
          <div className="row-end">
            <button type="button" className="btn btn-ghost" onClick={() => setDraft(null)}>取消</button>
            <button className="btn btn-primary" type="submit">保存账本</button>
          </div>
        </form>
      ) : null}
    </section>
  );
}

function CategoryManager() {
  const { categories, refresh, flash } = useBook();
  const [kind, setKind] = useState('expense');
  const [draft, setDraft] = useState(null);
  const list = categories.filter((item) => item.kind === kind);

  async function save(event) {
    event.preventDefault();
    try {
      if (draft.id) await api(`/api/categories/${draft.id}`, { method: 'PATCH', body: { name: draft.name, icon: draft.icon, color: draft.color } });
      else await api('/api/categories', { method: 'POST', body: { name: draft.name, icon: draft.icon, color: draft.color, kind } });
      setDraft(null);
      refresh();
    } catch (error) {
      flash(error.message);
    }
  }

  async function remove(item) {
    try {
      await api(`/api/categories/${item.id}`, { method: 'DELETE' });
      refresh();
    } catch (error) {
      flash(error.message);
    }
  }

  return (
    <section className="card">
      <div className="card-title">
        <h2>分类</h2>
        <button type="button" className="text-btn" onClick={() => setDraft({ name: '', icon: '📝', color: COLORS[0] })}>新建</button>
      </div>
      <div className="seg">
        <button type="button" className={kind === 'expense' ? 'on' : ''} onClick={() => setKind('expense')}>支出</button>
        <button type="button" className={kind === 'income' ? 'on' : ''} onClick={() => setKind('income')}>收入</button>
      </div>
      <ul className="plain-list">
        {list.map((item) => (
          <li key={item.id}>
            <span>{item.icon} {item.name}</span>
            <span className="row-end">
              <button type="button" className="text-btn" onClick={() => setDraft(item)}>改名</button>
              <button type="button" className="text-btn" onClick={() => remove(item)}>删除</button>
            </span>
          </li>
        ))}
      </ul>
      {draft ? (
        <form className="stack" onSubmit={save}>
          <input value={draft.name} maxLength={8} placeholder="分类名称" onChange={(event) => setDraft({ ...draft, name: event.target.value })} />
          <div className="emoji-grid">
            {CAT_ICONS.map((icon) => <button type="button" key={icon} className={draft.icon === icon ? 'on' : ''} onClick={() => setDraft({ ...draft, icon })}>{icon}</button>)}
          </div>
          <div className="row-end">
            <button type="button" className="btn btn-ghost" onClick={() => setDraft(null)}>取消</button>
            <button className="btn btn-primary" type="submit">保存分类</button>
          </div>
        </form>
      ) : null}
    </section>
  );
}
