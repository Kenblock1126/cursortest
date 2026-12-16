import { useState } from 'react';
import { api } from '../api';
import { money, todayStr } from '../format';
import { useBook } from '../store';
import { LedgerSelect, PageHead } from './ui';

export function ChatBook() {
  const { categories, accounts, ledgers, ledgerId, refresh, flash } = useBook();
  const [text, setText] = useState('');
  const [messages, setMessages] = useState([
    { id: 'hi', role: 'bot', text: '直接说就行。比如「午饭 35 地铁 6」，或者「昨天工资 18000」。我会拆成几笔，你确认后再入账。' },
  ]);
  const [busy, setBusy] = useState(false);

  async function send(event) {
    event.preventDefault();
    const content = text.trim();
    if (!content || busy) return;
    setText('');
    setBusy(true);
    const mine = { id: crypto.randomUUID(), role: 'user', text: content };
    setMessages((prev) => [...prev, mine]);
    try {
      const result = await api('/api/parse', { method: 'POST', body: { text: content, today: todayStr() } });
      if (result.error) {
        setMessages((prev) => [...prev, { id: crypto.randomUUID(), role: 'bot', text: result.error }]);
      } else {
        setMessages((prev) => [...prev, {
          id: crypto.randomUUID(),
          role: 'bot',
          items: result.items.map((item) => ({ ...item })),
          saved: false,
        }]);
      }
    } catch (error) {
      setMessages((prev) => [...prev, { id: crypto.randomUUID(), role: 'bot', text: error.message }]);
    } finally {
      setBusy(false);
    }
  }

  function updateItem(messageId, index, patch) {
    setMessages((prev) => prev.map((message) => {
      if (message.id !== messageId) return message;
      const items = message.items.map((item, itemIndex) => (itemIndex === index ? { ...item, ...patch } : item));
      return { ...message, items };
    }));
  }

  async function commit(message) {
    const ledger = ledgerId !== 'all' ? Number(ledgerId) : ledgers[0]?.id;
    const accountId = Number(localStorage.getItem('yy-account')) || accounts[0]?.id;
    if (!ledger || !accountId) {
      flash('先准备好账本和账户');
      return;
    }
    try {
      const ids = [];
      for (const item of message.items) {
        const saved = await api('/api/transactions', {
          method: 'POST',
          body: {
            kind: item.kind,
            amountCents: Number(item.amountCents),
            categoryId: Number(item.categoryId),
            accountId,
            ledgerId: ledger,
            note: item.note,
            tags: '',
            occurredOn: item.occurredOn,
          },
        });
        ids.push(saved.id);
      }
      setMessages((prev) => prev.map((item) => (item.id === message.id ? { ...item, saved: true, ids } : item)));
      refresh();
      flash(`记下 ${ids.length} 笔`);
    } catch (error) {
      flash(error.message);
    }
  }

  async function undo(message) {
    for (const id of message.ids || []) {
      await api(`/api/transactions/${id}`, { method: 'DELETE' });
    }
    setMessages((prev) => prev.map((item) => (item.id === message.id ? { ...item, saved: false, ids: [] } : item)));
    refresh();
    flash('这几笔撤掉了');
  }

  return (
    <div className="page chat-page">
      <PageHead title="聊天记账" eyebrow="一句话，多笔账">
        <LedgerSelect />
      </PageHead>
      <div className="chat-log">
        {messages.map((message) => (
          <article key={message.id} className={`bubble ${message.role}`}>
            {message.text ? <p>{message.text}</p> : null}
            {message.items ? (
              <div className="parse-list">
                {message.items.map((item, index) => (
                  <div key={`${message.id}-${index}`} className="parse-card">
                    <div>
                      <strong>{item.kind === 'income' ? '收入' : '支出'} ¥{money(item.amountCents)}</strong>
                      <small>{item.occurredOn}{item.note ? ` · ${item.note}` : ''}{item.guessed ? ' · 我猜的' : ''}</small>
                    </div>
                    <select
                      aria-label="分类"
                      disabled={message.saved}
                      value={item.categoryId}
                      onChange={(event) => {
                        const category = categories.find((row) => row.id === Number(event.target.value));
                        updateItem(message.id, index, { categoryId: category.id, categoryName: category.name, kind: category.kind, guessed: false });
                      }}
                    >
                      {categories.filter((row) => row.kind === item.kind).map((row) => (
                        <option key={row.id} value={row.id}>{row.icon} {row.name}</option>
                      ))}
                    </select>
                  </div>
                ))}
                {message.saved
                  ? <button type="button" className="btn btn-ghost" onClick={() => undo(message)}>撤销这几笔</button>
                  : <button type="button" className="btn btn-primary" onClick={() => commit(message)}>记入{ledgerId === 'all' ? ledgers[0]?.name || '' : ''}</button>}
              </div>
            ) : null}
          </article>
        ))}
      </div>
      <form className="chat-form" onSubmit={send}>
        <input value={text} onChange={(event) => setText(event.target.value)} placeholder="午饭 32 地铁 6" aria-label="说一笔账" />
        <button className="btn btn-primary" type="submit" disabled={busy}>发送</button>
      </form>
    </div>
  );
}
