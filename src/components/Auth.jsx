import { useState } from 'react';
import { api } from '../api';
import { Pet } from './Pet';

export function Auth({ onLogin }) {
  const [mode, setMode] = useState('login');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [nickname, setNickname] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      const path = mode === 'login' ? '/api/auth/login' : '/api/auth/register';
      const user = await api(path, { method: 'POST', body: { username, password, nickname } });
      onLogin(user);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function demo() {
    setBusy(true);
    setError('');
    try {
      const user = await api('/api/auth/login', { method: 'POST', body: { username: 'demo', password: 'demo123' } });
      onLogin(user);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="auth">
      <section className="auth-hero">
        <Pet mood="happy" say="手机、平板、电脑，打开都是这一本账。" size={132} />
        <h1>圆圆记账</h1>
        <p className="lede">随手记下每一笔，账本、资产、预算和图表都在浏览器里。换个设备登录，还是同一本账。</p>
        <ul className="hero-points">
          <li>两步记账，也能一句话记多笔</li>
          <li>日常、旅行、装修，账本分开算</li>
          <li>资产、预算、日历和每日小票</li>
        </ul>
      </section>
      <section className="auth-panel">
        <form className="auth-card" onSubmit={submit}>
          <div className="seg" role="tablist">
            <button type="button" className={mode === 'login' ? 'on' : ''} onClick={() => setMode('login')}>登录</button>
            <button type="button" className={mode === 'register' ? 'on' : ''} onClick={() => setMode('register')}>注册</button>
          </div>
          <label>
            用户名
            <input value={username} onChange={(event) => setUsername(event.target.value)} autoComplete="username" required minLength={2} maxLength={20} />
          </label>
          {mode === 'register' ? (
            <label>
              怎么称呼你
              <input value={nickname} onChange={(event) => setNickname(event.target.value)} maxLength={20} placeholder="可以先不填" />
            </label>
          ) : null}
          <label>
            密码
            <input type="password" value={password} onChange={(event) => setPassword(event.target.value)} autoComplete={mode === 'login' ? 'current-password' : 'new-password'} required minLength={6} />
          </label>
          {error ? <p className="form-error">{error}</p> : null}
          <button className="btn btn-primary" type="submit" disabled={busy}>{busy ? '请稍等…' : (mode === 'login' ? '进入账本' : '创建账本')}</button>
          <button className="btn btn-ghost" type="button" onClick={demo} disabled={busy}>先看看演示账本</button>
          <p className="fine">演示账号 demo，密码 demo123。里面有这个月的示例账单。</p>
        </form>
      </section>
    </div>
  );
}
