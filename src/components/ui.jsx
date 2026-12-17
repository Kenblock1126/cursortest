import { useEffect, useRef, useState } from 'react';
import { useBook } from '../store';

export function Icon({ name }) {
  const props = {
    width: 22,
    height: 22,
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 1.8,
    strokeLinecap: 'round',
    strokeLinejoin: 'round',
    'aria-hidden': true,
  };
  if (name === 'list') return <svg {...props}><path d="M8 7h11M8 12h11M8 17h8" /><path d="M4 7h.01M4 12h.01M4 17h.01" /></svg>;
  if (name === 'chart') return <svg {...props}><path d="M5 19V10M12 19V5M19 19v-7" /></svg>;
  if (name === 'cal') return <svg {...props}><rect x="4" y="5" width="16" height="15" rx="2" /><path d="M8 3v4M16 3v4M4 10h16" /></svg>;
  if (name === 'wallet') return <svg {...props}><rect x="3" y="6" width="18" height="13" rx="2" /><path d="M3 10h18M16 15h2" /></svg>;
  if (name === 'flag') return <svg {...props}><path d="M6 4v16" /><path d="M6 5h11l-2 3.5L17 12H6" /></svg>;
  if (name === 'chat') return <svg {...props}><path d="M6 17.5 4 20V6.5A2.5 2.5 0 0 1 6.5 4h11A2.5 2.5 0 0 1 20 6.5v7A2.5 2.5 0 0 1 17.5 16H8z" /></svg>;
  if (name === 'user') return <svg {...props}><circle cx="12" cy="8" r="3" /><path d="M5 19c1.4-2.6 3.9-4 7-4s5.6 1.4 7 4" /></svg>;
  return <svg {...props}><path d="M12 5v14M5 12h14" /></svg>;
}

export function PageHead({ title, eyebrow, children }) {
  return (
    <header className="page-head">
      <div>
        {eyebrow ? <p className="eyebrow">{eyebrow}</p> : null}
        <h1>{title}</h1>
      </div>
      <div className="head-tools">{children}</div>
    </header>
  );
}

export function LedgerSelect() {
  const { ledgers, ledgerId, setLedgerId } = useBook();
  return (
    <label className="ledger-pick">
      <span className="sr">账本</span>
      <select value={ledgerId} onChange={(event) => setLedgerId(event.target.value)} aria-label="切换账本">
        <option value="all">全部账本</option>
        {ledgers.map((ledger) => (
          <option key={ledger.id} value={ledger.id}>{ledger.icon} {ledger.name}</option>
        ))}
      </select>
    </label>
  );
}

export function Overlay({ open, onClose, variant = 'sheet', label, wide, children }) {
  const [mounted, setMounted] = useState(open);
  const [leaving, setLeaving] = useState(false);
  const cache = useRef(children);
  if (open) cache.current = children;

  useEffect(() => {
    if (open) {
      setMounted(true);
      setLeaving(false);
      return undefined;
    }
    if (!mounted) return undefined;
    setLeaving(true);
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const timer = setTimeout(() => setMounted(false), reduce ? 0 : 280);
    return () => clearTimeout(timer);
  }, [open, mounted]);

  if (!mounted) return null;
  const panel = variant === 'dialog' ? 'dialog' : (wide ? 'sheet sheet-wide' : 'sheet');
  return (
    <div className={leaving ? 'mask out' : 'mask'} onMouseDown={onClose}>
      <div
        className={leaving ? `${panel} out` : panel}
        role="dialog"
        aria-modal="true"
        aria-label={label}
        onMouseDown={(event) => event.stopPropagation()}
      >
        {open && !leaving ? children : cache.current}
      </div>
    </div>
  );
}

export function Fold({ open, children }) {
  const cache = useRef(null);
  if (open) cache.current = children;
  return (
    <div className={open ? 'fold open' : 'fold'}>
      <div className="fold-inner" inert={open ? undefined : true}>{open ? children : cache.current}</div>
    </div>
  );
}

export function Mask({ title, onClose, children, wide, open = true }) {
  return (
    <Overlay open={open} onClose={onClose} variant="sheet" label={title} wide={wide}>
      <div className="sheet-bar">
        <h2>{title}</h2>
        <button type="button" className="icon-btn" onClick={onClose} aria-label="关闭">×</button>
      </div>
      {children}
    </Overlay>
  );
}

export function Confirm({ title, body, confirmLabel, onConfirm, onClose, open = true }) {
  return (
    <Overlay open={open} onClose={onClose} variant="dialog" label={title}>
      <h3>{title}</h3>
      <p>{body}</p>
      <div className="row-end">
        <button type="button" className="btn btn-ghost" onClick={onClose}>取消</button>
        <button type="button" className="btn btn-danger" onClick={onConfirm}>{confirmLabel}</button>
      </div>
    </Overlay>
  );
}
