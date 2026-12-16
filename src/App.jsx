import { useEffect, useState } from 'react';
import { api } from './api';
import { Auth } from './components/Auth';
import { Shell } from './components/Shell';
import { BookProvider } from './store';

export default function App() {
  const [user, setUser] = useState(undefined);

  useEffect(() => {
    api('/api/me').then(setUser).catch(() => setUser(null));
  }, []);

  if (user === undefined) return <div className="boot">圆圆正在翻开账本…</div>;
  if (!user) return <Auth onLogin={setUser} />;
  return (
    <BookProvider user={user} onLogout={() => setUser(null)}>
      <Shell />
    </BookProvider>
  );
}
