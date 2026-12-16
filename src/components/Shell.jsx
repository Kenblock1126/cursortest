import { useState } from 'react';
import { Assets } from './Assets';
import { Budget } from './Budget';
import { CalendarView } from './CalendarView';
import { ChatBook } from './ChatBook';
import { Composer } from './Composer';
import { Home } from './Home';
import { Mine } from './Mine';
import { Stats } from './Stats';
import { useBook } from '../store';
import { Icon } from './ui';

const NAV = [
  { id: 'home', label: '明细', icon: 'list' },
  { id: 'stats', label: '图表', icon: 'chart' },
  { id: 'calendar', label: '日历', icon: 'cal' },
  { id: 'assets', label: '资产', icon: 'wallet' },
  { id: 'budget', label: '预算', icon: 'flag' },
  { id: 'chat', label: '聊天', icon: 'chat' },
  { id: 'mine', label: '我的', icon: 'user' },
];

export function Shell() {
  const { refresh } = useBook();
  const [route, setRoute] = useState('home');
  const [composer, setComposer] = useState(null);

  function openAdd() {
    const dock = document.querySelector('.dock');
    const amount = document.getElementById('dock-amount');
    if (dock && getComputedStyle(dock).display !== 'none' && amount) {
      amount.focus();
      return;
    }
    setComposer({});
  }

  return (
    <div className="shell">
      <aside className="side">
        <div className="brand"><span className="brand-mark">圆</span><span className="brand-name">圆圆记账</span></div>
        <nav>
          {NAV.map((item) => (
            <button type="button" key={item.id} className={route === item.id ? 'side-btn on' : 'side-btn'} onClick={() => setRoute(item.id)} aria-label={item.label} aria-current={route === item.id ? 'page' : undefined}>
              <Icon name={item.icon} />
              <span className="side-label">{item.label}</span>
            </button>
          ))}
        </nav>
        <button type="button" className="btn btn-primary side-add" onClick={openAdd}>记一笔</button>
      </aside>
      <main className="main">
        {route === 'home' && <Home onOpen={setComposer} />}
        {route === 'stats' && <Stats />}
        {route === 'calendar' && <CalendarView onOpen={setComposer} />}
        {route === 'assets' && <Assets onOpen={setComposer} />}
        {route === 'budget' && <Budget />}
        {route === 'chat' && <ChatBook />}
        {route === 'mine' && <Mine onNavigate={setRoute} />}
      </main>
      <aside className="dock">
        <Composer variant="dock" onSaved={refresh} />
      </aside>
      <nav className="tabbar">
        {NAV.filter((item) => ['home', 'stats'].includes(item.id)).map((item) => (
          <button type="button" key={item.id} className={route === item.id ? 'on' : ''} onClick={() => setRoute(item.id)} aria-current={route === item.id ? 'page' : undefined}>
            <Icon name={item.icon} /><span>{item.label}</span>
          </button>
        ))}
        <button type="button" className="tab-plus" onClick={openAdd} aria-label="记一笔"><Icon name="plus" /></button>
        {NAV.filter((item) => ['assets', 'mine'].includes(item.id)).map((item) => (
          <button type="button" key={item.id} className={route === item.id ? 'on' : ''} onClick={() => setRoute(item.id)}>
            <Icon name={item.icon} /><span>{item.label}</span>
          </button>
        ))}
      </nav>
      {composer ? (
        <div className="mask" onMouseDown={() => setComposer(null)}>
          <div className="sheet" role="dialog" aria-modal="true" aria-label={composer.id ? '改一笔' : '记一笔'} onMouseDown={(event) => event.stopPropagation()}>
            <div className="sheet-bar">
              <h2>{composer.id ? '改一笔' : '记一笔'}</h2>
              <button type="button" className="icon-btn" onClick={() => setComposer(null)} aria-label="关闭">×</button>
            </div>
            <Composer initial={composer} variant="modal" onSaved={refresh} onClose={() => setComposer(null)} />
          </div>
        </div>
      ) : null}
    </div>
  );
}
