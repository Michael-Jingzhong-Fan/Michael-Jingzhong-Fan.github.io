'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { Search, Menu, X, ArrowUpRight } from 'lucide-react';
import { z } from 'zod';
import { request } from '@/lib/api';
import { entrySchema, type Entry } from '@/lib/contracts';
const links = [
  ['Journal', '/journal'],
  ['Collections', '/collections'],
  ['Observatory', '/observatory'],
  ['Dream palace', '/palace'],
];
export function Header() {
  const path = usePathname();
  const [menu, setMenu] = useState(false);
  const [search, setSearch] = useState(false);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 'k') {
        e.preventDefault();
        setSearch(true);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  return (
    <>
      <header className="site-header">
        <Link className="brand" href="/">
          <i>m.</i>
          <span>
            THE IN-BETWEEN<small>A PERSONAL COLLECTION</small>
          </span>
        </Link>
        <nav aria-label="Main navigation" className={menu ? 'nav open' : 'nav'}>
          {links.map(([name, url]) => (
            <Link
              key={url}
              href={url}
              aria-current={path.startsWith(url) ? 'page' : undefined}
              onClick={() => setMenu(false)}
            >
              {name}
              {url === '/palace' && <small className="badge">3D</small>}
            </Link>
          ))}
        </nav>
        <button
          className="icon-button"
          aria-label="Search the collection"
          onClick={() => setSearch(true)}
        >
          <Search size={19} />
        </button>
        <button
          className="icon-button mobile-menu"
          aria-label={menu ? 'Close menu' : 'Open menu'}
          aria-expanded={menu}
          onClick={() => setMenu(!menu)}
        >
          {menu ? <X /> : <Menu />}
        </button>
      </header>
      <SearchDialog open={search} close={() => setSearch(false)} />
    </>
  );
}
export function Footer() {
  return (
    <footer className="container">
      <div className="footer-top">
        <Link className="signature" href="/">
          m.
        </Link>
        <p>
          A little space for a curious mind.
          <br />
          Always a work in progress.
        </p>
        <Link href="/palace">Take the scenic route ↗</Link>
      </div>
      <div className="footer-bottom">
        <span>© Michael Fan · The In-Between</span>
        <div>
          <Link href="/about">About</Link>
          <Link href="/studio">Studio</Link>
          <a href="/feed.xml">RSS</a>
          <a href="https://github.com/Michael-Jingzhong-Fan/Michael-Jingzhong-Fan.github.io">
            GitHub ↗
          </a>
        </div>
      </div>
    </footer>
  );
}
function SearchDialog({ open, close }: { open: boolean; close: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [q, setQ] = useState('');
  const [results, setResults] = useState<Entry[]>([]);
  const [error, setError] = useState('');
  const [completedQuery, setCompletedQuery] = useState<string | null>(null);
  useEffect(() => {
    if (open) dialog.current?.showModal();
    else dialog.current?.close();
  }, [open]);
  useEffect(() => {
    if (!open) return;
    const abort = new AbortController();
    const timer = setTimeout(() => {
      request(`entries?q=${encodeURIComponent(q)}`, { signal: abort.signal })
        .then((v) => {
          const parsed = z.object({ entries: z.array(entrySchema) }).parse(v);
          if (!abort.signal.aborted) {
            setResults(parsed.entries);
            setError('');
            setCompletedQuery(q);
          }
        })
        .catch(() => {
          if (!abort.signal.aborted) {
            setResults([]);
            setError('Search is taking a moment. Please try again.');
            setCompletedQuery(q);
          }
        });
    }, 200);
    return () => {
      clearTimeout(timer);
      abort.abort();
    };
  }, [q, open]);
  return (
    <dialog
      ref={dialog}
      onClose={close}
      onCancel={close}
      onClick={(e) => {
        if (e.target === e.currentTarget) close();
      }}
      className="search-dialog"
      aria-label="Search the collection"
    >
      <div className="panel-heading">
        <h2>Find a little something.</h2>
        <button className="icon-button" aria-label="Close search" onClick={close}>
          <X />
        </button>
      </div>
      <label>
        Search journal entries
        <input
          autoFocus
          type="search"
          onKeyDown={(event) => {
            if (event.key === 'Escape') {
              event.preventDefault();
              close();
            }
          }}
          maxLength={120}
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="A thought, a topic, a memory…"
        />
      </label>
      {completedQuery === q && error && <p role="alert">{error}</p>}
      {completedQuery !== q && <p role="status">Finding a thread…</p>}
      {completedQuery === q && !error && !results.length && (
        <p>No entries found. Try another thread.</p>
      )}
      <div className="search-results">
        {(completedQuery === q ? results : []).map((e) => (
          <Link href={`/journal/${e.slug}`} key={e.slug} onClick={close}>
            <span>
              {e.title}
              <small>{e.category}</small>
            </span>
            <ArrowUpRight size={17} />
          </Link>
        ))}
      </div>
    </dialog>
  );
}
