import { useEffect, useState } from 'react';
import { api } from '../api';
import { useBook } from '../store';
import { Confirm, Mask, PageHead } from './ui';

const LEDGER_ICONS = ['🏠', '✈️', '🛠️', '💑', '🎁', '📚', '🐷', '🌿', '💼', '🎯'];
const CAT_ICONS = [
  '🍜', '🍱', '🍚', '🍛', '🍔', '🍕', '🍟', '🌭', '🥗', '🍣', '🥐', '🍰', '🧁', '🍪', '🍩', '🍫', '🍬', '🍎', '🍉', '🍇', '🍓', '🥦', '☕', '🍵', '🧋', '🍺', '🍷', '🥂', '🥛', '🥤', '🚬',
  '🛒', '🛍️', '👕', '👗', '👠', '👟', '👜', '👓', '⌚', '💍', '💄', '🎁', '🧴', '🧻', '🧼',
  '🏠', '🏡', '🛏️', '🛋️', '💡', '💧', '🔥', '🔌', '🧹', '🧺', '📦', '🔑', '🗑️',
  '🚌', '🚇', '🚕', '🚗', '🚙', '⛽', '🅿️', '🚲', '🏍️', '🚄', '✈️', '🚢', '🏨', '🎫', '🗺️', '🧳',
  '🎬', '🎮', '🎤', '🎵', '🎧', '📷', '📺', '📚', '✏️', '🎓', '🎨', '🧸', '👶', '🍼',
  '🐱', '🐶', '🐾', '🐟', '⚽', '🏀', '🏊', '🚴', '💪', '🏋️',
  '💊', '🏥', '🩺', '🦷', '💉', '🩹', '💇', '💅', '💐', '🎉', '🎊', '📞', '📱', '💻', '🔧', '🛠️',
  '💰', '💳', '🏦', '💵', '💸', '💴', '📈', '📉', '🧾', '🏆', '🪙', '🏷️', '🛡️', '🧧', '💼', '📝', '📌', '❤️', '🙏', '🎰', '⚖️',
];
const COLORS = ['#C2411D', '#E25B32', '#D98324', '#2E8B8B', '#3D7A9A', '#3E6B4F', '#7A5EA7', '#C4476A'];

export function Mine({ onNavigate }) {
  const book = useBook();
  const [nickname, setNickname] = useState(book.user.nickname);
  const [csv, setCsv] = useState('');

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
        </div>
      </section>
      <section className="card">
        <h2>怎么称呼你</h2>
        <form className="inline-form" onSubmit={saveNick}>
          <input value={nickname} maxLength={20} onChange={(event) => setNickname(event.target.value)} />
          <button className="btn btn-primary" type="submit">保存</button>
        </form>
      </section>
      <LedgerManager />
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
      <PasswordForm />
      {book.user.isAdmin ? <AdminPanel /> : null}
      <section className="card about">
        <h2>这本账放在哪</h2>
        <p>圆圆记账跑在浏览器里。同一账号在手机、平板和电脑打开，看到的是同一本账，数据记在你自己的服务上。</p>
        <button type="button" className="btn btn-ghost" onClick={logout}>退出登录</button>
      </section>
    </div>
  );
}

function PasswordForm() {
  const { flash } = useBook();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');

  async function save(event) {
    event.preventDefault();
    try {
      await api('/api/me/password', { method: 'POST', body: { current, next } });
      setCurrent('');
      setNext('');
      flash('密码改好了');
    } catch (error) {
      flash(error.message);
    }
  }

  return (
    <section className="card">
      <h2>改密码</h2>
      <form className="stack" onSubmit={save}>
        <input type="password" value={current} placeholder="现在的密码" autoComplete="current-password" onChange={(event) => setCurrent(event.target.value)} />
        <input type="password" value={next} placeholder="新密码，至少 6 位" autoComplete="new-password" onChange={(event) => setNext(event.target.value)} />
        <button className="btn btn-primary" type="submit">保存新密码</button>
      </form>
    </section>
  );
}

function AdminPanel() {
  const { flash, refresh } = useBook();
  const [overview, setOverview] = useState(null);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [nickname, setNickname] = useState('');

  async function load() {
    try {
      setOverview(await api('/api/admin/overview'));
    } catch (error) {
      flash(error.message);
    }
  }

  useEffect(() => {
    load();
  }, []);

  async function createUser(event) {
    event.preventDefault();
    try {
      await api('/api/admin/users', { method: 'POST', body: { username, password, nickname } });
      setUsername('');
      setPassword('');
      setNickname('');
      flash('账号开好了');
      refresh();
      load();
    } catch (error) {
      flash(error.message);
    }
  }

  async function resetPassword(userId) {
    const next = window.prompt('新密码，至少 6 位');
    if (!next) return;
    try {
      await api(`/api/admin/users/${userId}`, { method: 'PATCH', body: { password: next } });
      flash('密码已重置');
    } catch (error) {
      flash(error.message);
    }
  }

  async function setRole(ledgerId, userId, role) {
    try {
      await api('/api/admin/permissions', { method: 'PUT', body: { ledgerId, userId, role } });
      load();
    } catch (error) {
      flash(error.message);
    }
  }

  if (!overview) return null;
  const roleOf = (ledgerId, userId) => overview.permissions.find((item) => item.ledgerId === ledgerId && item.userId === userId)?.role || '';

  return (
    <section className="card">
      <h2>管理员</h2>
      <p className="fine">给别人开账号，并决定谁能看、谁能改每一本账。账本主人自己始终能改。</p>
      <form className="stack" onSubmit={createUser}>
        <input value={username} placeholder="用户名" maxLength={20} onChange={(event) => setUsername(event.target.value)} />
        <input value={nickname} placeholder="怎么称呼，可以不填" maxLength={20} onChange={(event) => setNickname(event.target.value)} />
        <input type="password" value={password} placeholder="初始密码" onChange={(event) => setPassword(event.target.value)} />
        <button className="btn btn-primary" type="submit">开账号</button>
      </form>
      <div className="perm-list">
        {overview.users.map((person) => (
          <div className="perm-user" key={person.id}>
            <span>{person.nickname} @{person.username}{person.isAdmin ? ' · 管理员' : ''}</span>
            <button type="button" className="btn btn-ghost" onClick={() => resetPassword(person.id)}>重置密码</button>
          </div>
        ))}
      </div>
      {overview.ledgers.map((ledger) => (
        <div className="perm-ledger" key={ledger.id}>
          <h3>{ledger.icon} {ledger.name}</h3>
          <p className="fine">主人 @{ledger.owner}</p>
          {overview.users.filter((person) => person.username !== ledger.owner).map((person) => (
            <label className="perm-row" key={person.id}>
              <span>@{person.username}</span>
              <select value={roleOf(ledger.id, person.id)} onChange={(event) => setRole(ledger.id, person.id, event.target.value)}>
                <option value="">不可见</option>
                <option value="viewer">只能看</option>
                <option value="editor">可以改</option>
              </select>
            </label>
          ))}
        </div>
      ))}
    </section>
  );
}

function LedgerManager() {
  const { ledgers, refresh, flash } = useBook();
  const [draft, setDraft] = useState(null);
  const [removeTarget, setRemoveTarget] = useState(null);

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

  async function removeLedger() {
    if (!removeTarget) return;
    try {
      await api(`/api/ledgers/${removeTarget.id}`, { method: 'DELETE' });
      setRemoveTarget(null);
      setDraft(null);
      refresh();
    } catch (error) {
      setRemoveTarget(null);
      flash(error.message);
    }
  }

  return (
    <section className="card">
      <div className="card-title">
        <h2>账本</h2>
        <button type="button" className="text-btn" onClick={() => setDraft({ name: '', icon: '📒', color: COLORS[0] })}>新建</button>
      </div>
      <div className="ledger-grid">
        {ledgers.map((ledger) => (
          <button type="button" key={ledger.id} className="ledger-card" onClick={() => setDraft(ledger)}>
            <span className="cat-icon" style={{ background: `${ledger.color}22` }}>{ledger.icon}</span>
            <span>{ledger.name}</span>
          </button>
        ))}
      </div>
      <Mask open={!!draft} title={draft?.id ? '编辑账本' : '新建账本'} onClose={() => setDraft(null)}>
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
              {draft.id ? <button type="button" className="btn btn-ghost" onClick={() => setRemoveTarget(draft)}>删除</button> : null}
              <button className="btn btn-primary" type="submit">保存账本</button>
            </div>
          </form>
        ) : null}
      </Mask>
      <Confirm
        open={!!removeTarget}
        title={removeTarget ? `删除「${removeTarget.name}」？` : '删除账本？'}
        body="这本账里的账单和预算会一起删掉。"
        confirmLabel="删除账本"
        onClose={() => setRemoveTarget(null)}
        onConfirm={removeLedger}
      />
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
      setDraft(null);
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
      <div className="cat-grid">
        {list.map((item) => (
          <button type="button" key={item.id} className="cat" onClick={() => setDraft(item)}>
            <span className="cat-icon" style={{ background: `${item.color}22` }}>{item.icon}</span>
            <span>{item.name}</span>
          </button>
        ))}
      </div>
      <Mask open={!!draft} title={draft?.id ? '编辑分类' : '新建分类'} onClose={() => setDraft(null)}>
        {draft ? (
          <form className="stack" onSubmit={save}>
            <input value={draft.name} maxLength={8} placeholder="分类名称" onChange={(event) => setDraft({ ...draft, name: event.target.value })} />
            <div className="emoji-grid cat-icons">
              {CAT_ICONS.map((icon) => <button type="button" key={icon} className={draft.icon === icon ? 'on' : ''} onClick={() => setDraft({ ...draft, icon })}>{icon}</button>)}
            </div>
            <div className="swatches">
              {COLORS.map((color) => <button type="button" key={color} className={draft.color === color ? 'on' : ''} style={{ background: color }} onClick={() => setDraft({ ...draft, color })} aria-label={color} />)}
            </div>
            <div className="row-end">
              {draft.id ? <button type="button" className="btn btn-ghost" onClick={() => remove(draft)}>删除</button> : null}
              <button className="btn btn-primary" type="submit">保存分类</button>
            </div>
          </form>
        ) : null}
      </Mask>
    </section>
  );
}
