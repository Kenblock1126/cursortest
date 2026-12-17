import { useRef, useState } from 'react';
import { Assets } from './Assets';
import { Budget } from './Budget';
import { CalendarView } from './CalendarView';
import { Composer } from './Composer';
import { Home } from './Home';
import { Mine } from './Mine';
import { Stats } from './Stats';
import { useBook } from '../store';
import { Icon, Overlay } from './ui';

const NAV = [
  { id: 'home', label: '明细', icon: 'list' },
  { id: 'stats', label: '图表', icon: 'chart' },
  { id: 'calendar', label: '日历', icon: 'cal' },
  { id: 'assets', label: '资产', icon: 'wallet' },
  { id: 'budget', label: '预算', icon: 'flag' },
  { id: 'mine', label: '我的', icon: 'user' },
];

export function Shell() {
  const { refresh } = useBook();
  const [route, setRoute] = useState('home');
  const [composer, setComposer] = useState(null);
  const [gen, setGen] = useState(0);
  const shown = useRef(null);
  if (composer) shown.current = composer;
  const current = composer || shown.current;

  function showComposer(next) {
    if (next) setGen((value) => value + 1);
    setComposer(next);
  }

  function openAdd() {
    const dock = document.querySelector('.dock');
    const amount = document.getElementById('dock-amount');
    if (dock && getComputedStyle(dock).display !== 'none' && amount) {
      amount.focus();
      return;
    }
    showComposer({});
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
        <div key={route} className="page-in">
          {route === 'home' && <Home onOpen={showComposer} />}
          {route === 'stats' && <Stats />}
          {route === 'calendar' && <CalendarView onOpen={showComposer} />}
          {route === 'assets' && <Assets onOpen={showComposer} />}
          {route === 'budget' && <Budget />}
          {route === 'mine' && <Mine onNavigate={setRoute} />}
        </div>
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
      <Overlay open={!!composer} onClose={() => setComposer(null)} label={current?.id ? '改一笔' : '记一笔'}>
        {current ? (
          <>
            <div className="sheet-bar">
              <h2>{current.id ? '改一笔' : '记一笔'}</h2>
              <button type="button" className="icon-btn" onClick={() => setComposer(null)} aria-label="关闭">×</button>
            </div>
            <Composer key={gen} initial={current} variant="modal" onSaved={refresh} onClose={() => setComposer(null)} />
          </>
        ) : null}
      </Overlay>
    </div>
  );
}
