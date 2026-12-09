'use client';

import { FormEvent, useEffect, useRef, useState } from 'react';

type Book = { key: string; title: string; author: string; year?: number; subjects: string[]; pages?: number };
type Message = { role: 'user' | 'assistant'; content: string; books?: Book[]; toolLog?: string[]; taste?: string };
const STORAGE_KEY = 'booknook-reading-list-v1';
const LEGACY_STORAGE_KEY = 'pageturn-reading-list-v1';
const prompts = ['Recommend two short mystery novels I haven’t read', 'I liked Project Hail Mary. Something shorter and funnier?', 'Find me a cozy fantasy book'];
const NUMBER_WORDS: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6 };

function requestedCount(prompt: string): number {
  const match = prompt.toLowerCase().match(/\b(\d+|one|two|three|four|five|six)\b(?=\s+(?:\w+\s+){0,3}(?:books?|novels?|reads?|recommendations?|suggestions?|titles?))/);
  if (!match) return 4;
  const n = /^\d+$/.test(match[1]) ? parseInt(match[1], 10) : NUMBER_WORDS[match[1]];
  return Math.min(Math.max(n, 1), 6);
}

export default function Home() {
  const [draft, setDraft] = useState('');
  const [messages, setMessages] = useState<Message[]>([]);
  const [readingList, setReadingList] = useState<Book[]>([]);
  const [loading, setLoading] = useState(false);
  const [showList, setShowList] = useState(false);
  const [pending, setPending] = useState<Book[]>([]);
  const [approvalOpen, setApprovalOpen] = useState(false);
  const feedRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY) ?? localStorage.getItem(LEGACY_STORAGE_KEY);
      if (saved) {
        const parsed: unknown = JSON.parse(saved);
        if (Array.isArray(parsed)) {
          const books = parsed.filter((b): b is Book => b && typeof b === 'object' && typeof b.key === 'string' && typeof b.title === 'string' && typeof b.author === 'string' && Array.isArray(b.subjects));
          setReadingList(books);
          localStorage.setItem(STORAGE_KEY, JSON.stringify(books));
          localStorage.removeItem(LEGACY_STORAGE_KEY);
        } else {
          localStorage.removeItem(STORAGE_KEY);
          localStorage.removeItem(LEGACY_STORAGE_KEY);
        }
      }
    } catch { localStorage.removeItem(STORAGE_KEY); localStorage.removeItem(LEGACY_STORAGE_KEY); }
  }, []);
  useEffect(() => { feedRef.current?.scrollTo({ top: feedRef.current.scrollHeight, behavior: 'smooth' }); }, [messages, loading]);

  async function send(text = draft) {
    const prompt = text.trim();
    if (!prompt || loading) return;
    setDraft('');
    setMessages((old) => [...old, { role: 'user', content: prompt }]);
    setLoading(true);
    const count = requestedCount(prompt);
    try {
      const response = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt, readingList, count }),
      });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error ?? 'Search failed. Please try again.');
    const books: Book[] = (result.books ?? []).slice(0, count);
      setMessages((old) => [...old, { role: 'assistant', content: books.length ? `I used your ${result.taste} preferences and found ${books.length} possible reads. Pick any you want to save; nothing is added until you approve it.` : 'I couldn’t find new matches this time. Try another genre, mood, or book you enjoyed.', books, toolLog: result.toolLog, taste: result.taste }]);
    } catch (error) {
      setMessages((old) => [...old, { role: 'assistant', content: error instanceof Error ? error.message : 'The catalog is unavailable right now.' }]);
    } finally { setLoading(false); }
  }

  function togglePending(book: Book) {
    setPending((old) => old.some((b) => b.key === book.key) ? old.filter((b) => b.key !== book.key) : [...old, book]);
  }
  function saveApproved() {
    const existing = new Set(readingList.map((b) => b.key));
    const updated = [...readingList, ...pending.filter((b) => !existing.has(b.key))];
    setReadingList(updated);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(updated));
    setPending([]);
    setApprovalOpen(false);
    setMessages((old) => [...old, { role: 'assistant', content: `Approved. Added ${updated.length - readingList.length} book${updated.length - readingList.length === 1 ? '' : 's'} to your reading list.` }]);
  }
  function removeBook(key: string) {
    const updated = readingList.filter((b) => b.key !== key);
    setReadingList(updated);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(updated));
  }
  function onSubmit(event: FormEvent<HTMLFormElement>) { event.preventDefault(); void send(); }

  return <main className="shell"><div className="page-backdrop" aria-hidden="true"><img src="/figma-bookscape.svg" alt="" /></div><section className="app" aria-label="BookNook book recommendation chat">
    <header className="topbar">
      <div className="brand"><img className="wordmark" src="/booknook-wordmark.svg" alt="BookNook" /><p>Your next favorite is out there.</p></div>
      <div className="top-actions"><button className="list-count" onClick={() => setShowList(true)}>My list · {readingList.length}</button><button className="new-chat" onClick={() => { setMessages([]); setPending([]); setApprovalOpen(false); }}>New chat</button></div>
    </header>
    <div className="main"><div className="feed" ref={feedRef}>
      {messages.length === 0 && <div className="welcome"><div className="welcome-art" aria-hidden="true"><svg viewBox="0 0 72 54" fill="none"><path d="M36 13c-7-6-17-7-28-4v34c11-3 21-2 28 4m0-34c7-6 17-7 28-4v34c-11-3-21-2-28 4V13Z"/><path d="M13 17c6-1 12 0 17 2m-17 6c6-1 12 0 17 2m19-8c6-1 10-1 14 0m-14 6c6-1 10-1 14 0"/></svg></div><h2>What are you in the mood to read?</h2><p>Tell me what you’ve loved, what you’re craving, or how much time you have. I’ll find a few books to consider.</p><div className="chips">{prompts.map((p) => <button className="chip" key={p} onClick={() => void send(p)}>{p}</button>)}</div></div>}
      {messages.map((message, index) => <div className="message-group" key={index}><article className={`message ${message.role}`}>
        {message.role === 'assistant' && <div className="speaker">BOOKNOOK</div>}
        <div>{message.content}</div>
        {message.toolLog && <details className="tool-log"><summary>Agent activity · {message.toolLog.filter((x) => x.startsWith('search')).length} catalog searches</summary>{message.toolLog.join('\n')}</details>}
      </article>{!!message.books?.length && <section className="recommendation-results" aria-label="Book recommendations"><div className="recommendation-heading">BOOKS TO CONSIDER</div><div className="book-grid">{message.books.map((book) => {
          const saved = readingList.some((b) => b.key === book.key);
          const selected = pending.some((b) => b.key === book.key);
          return <div className="book" key={book.key}><h3 className="book-title">{book.title}</h3><p className="book-meta">{book.author}{book.year ? ` · ${book.year}` : ''}{book.pages ? ` · ${book.pages} pages` : ''}</p>{!!book.subjects.length && <div className="book-subject">{book.subjects.slice(0, 2).join(' · ')}</div>}<button className={`pick ${selected ? 'chosen' : ''}`} disabled={saved} onClick={() => togglePending(book)}>{saved ? 'On your list' : selected ? 'Selected ✓' : '＋ Select'}</button></div>;
        })}</div>{pending.length > 0 && <div className="proposal"><span>{pending.length} selected · review before saving</span><button onClick={() => setApprovalOpen(true)}>Review & approve</button></div>}</section>}</div>)}
      {loading && <div className="message assistant"><div className="speaker">BOOKNOOK</div><div className="loading-dots">Searching the catalog<span> · · ·</span></div></div>}
      <div />
    </div><div className="composer-wrap"><form className="composer" onSubmit={onSubmit}><input value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="Describe the book you’re looking for..." aria-label="Your book request" maxLength={500} /><button className="send" type="submit" disabled={!draft.trim() || loading} aria-label="Send message">↑</button></form><p className="fineprint">Suggestions come from Open Library · You approve every addition</p></div></div>
  </section>
  {showList && <div className="list-panel" onMouseDown={(e) => { if (e.target === e.currentTarget) setShowList(false); }}><section className="list-card"><div className="list-heading"><h2>Your reading list</h2><button className="close" onClick={() => setShowList(false)} aria-label="Close">×</button></div>{readingList.length ? readingList.map((book) => <div className="list-item" key={book.key}><div><strong>{book.title}</strong><small>{book.author}</small></div><button className="remove" onClick={() => removeBook(book.key)}>Remove</button></div>) : <div className="empty-list">Your list is waiting for its first book.</div>}</section></div>}
  {approvalOpen && pending.length > 0 && <div className="approval-backdrop"><section className="approval-card" role="dialog" aria-modal="true" aria-labelledby="approval-title"><div className="approval-icon">✓</div><h2 id="approval-title">Add these to your list?</h2><p>You selected {pending.length} {pending.length === 1 ? 'book' : 'books'}. Nothing is saved until you approve.</p><ul>{pending.map((b) => <li key={b.key}>{b.title} <span>by {b.author}</span></li>)}</ul><div className="approval-actions"><button className="cancel" onClick={() => { setPending([]); setApprovalOpen(false); }}>Cancel</button><button className="primary" onClick={saveApproved}>Approve & save</button></div></section></div>}
  </main>;
}
