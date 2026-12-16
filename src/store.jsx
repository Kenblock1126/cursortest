import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { api } from './api';
import { todayStr } from './format';

const BookContext = createContext(null);

export function useBook() {
  const value = useContext(BookContext);
  if (!value) throw new Error('useBook 需要放在账本里');
  return value;
}

export function BookProvider({ user, onLogout, children }) {
  const [ledgers, setLedgers] = useState([]);
  const [accounts, setAccounts] = useState([]);
  const [categories, setCategories] = useState([]);
  const [tags, setTags] = useState([]);
  const [recentDates, setRecentDates] = useState([]);
  const [net, setNet] = useState(0);
  const [ledgerId, setLedgerId] = useState(() => localStorage.getItem('yy-ledger') || 'all');
  const [month, setMonth] = useState(() => todayStr().slice(0, 7));
  const [tx, setTx] = useState([]);
  const [budgets, setBudgets] = useState([]);
  const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState('');
  const [rev, setRev] = useState(0);

  const flash = useCallback((message) => {
    setToast(message);
    window.clearTimeout(flash.timer);
    flash.timer = window.setTimeout(() => setToast(''), 2400);
  }, []);

  const refresh = useCallback(() => setRev((value) => value + 1), []);

  useEffect(() => {
    localStorage.setItem('yy-ledger', ledgerId);
  }, [ledgerId]);

  useEffect(() => {
    let alive = true;
    (async () => {
      setLoading(true);
      try {
        const base = await api('/api/bootstrap');
        if (!alive) return;
        setLedgers(base.ledgers);
        setAccounts(base.accounts);
        setCategories(base.categories);
        setTags(base.tags);
        setRecentDates(base.recentDates);
        setNet(base.netWorth);
        let lid = ledgerId;
        if (lid !== 'all' && !base.ledgers.some((item) => String(item.id) === String(lid))) {
          lid = 'all';
          setLedgerId('all');
        }
        const query = new URLSearchParams({ month });
        if (lid !== 'all') query.set('ledgerId', lid);
        const [list, budgetRows] = await Promise.all([
          api(`/api/transactions?${query}`),
          api(`/api/budgets?${query}`),
        ]);
        if (!alive) return;
        setTx(list);
        setBudgets(budgetRows);
      } catch (error) {
        if (!alive) return;
        if (error.status === 401) onLogout();
        else flash(error.message);
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => {
      alive = false;
    };
  }, [month, ledgerId, rev, flash, onLogout]);

  const value = {
    user,
    ledgers,
    accounts,
    categories,
    tags,
    recentDates,
    net,
    ledgerId,
    setLedgerId,
    month,
    setMonth,
    tx,
    budgets,
    loading,
    toast,
    flash,
    refresh,
    rev,
    onLogout,
  };

  return (
    <BookContext.Provider value={value}>
      {children}
      {toast ? <div className="toast" role="status">{toast}</div> : null}
    </BookContext.Provider>
  );
}
