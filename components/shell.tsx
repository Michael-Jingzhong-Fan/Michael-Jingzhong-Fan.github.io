'use client';
import { ContentExplorer } from './content-explorer';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { Search, Menu, X, ArrowUpRight } from 'lucide-react';
import { z } from 'zod';
import { request } from '@/lib/api';
import { entrySchema, type Entry } from '@/lib/contracts';
import type { SiteChrome } from '@/lib/site-builder';
import { siteHref } from '@/lib/site-links';
export function Header({ site, base = '' }: { site: SiteChrome; base?: string }) {
  const links = [
    { label: 'Home', path: '/' },
    ...site.navigation.filter((n) => n.path !== '/'),
  ].map((n) => [n.label, siteHref(base, n.path)]);
  const path = usePathname();
  const header = useRef<HTMLElement>(null);
  const [menu, setMenu] = useState(false);
  const [search, setSearch] = useState(false);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.isComposing || e.altKey || document.querySelector('dialog[open]'))
        return;
      if ((e.ctrlKey || e.metaKey) && e.key === 'k') {
        e.preventDefault();
        setSearch(true);
      }
    };
    window.addEventListener('keydown', onKey);
    header.current?.setAttribute('data-interactive', 'true');
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  return (
    <>
      <header className="site-header" ref={header}>
        <Link className="brand" href={siteHref(base, '/')}>
          <i>{site.id === 'main' ? 'm.' : site.name.slice(0, 1).toLowerCase() + '.'}</i>
          <span>
            {site.name.toUpperCase()}
            <small>{site.description}</small>
          </span>
        </Link>
        <nav aria-label="Main navigation" className={menu ? 'nav open' : 'nav'}>
          {links.map(([name, url]) => (
            <Link
              key={url}
              href={url}
              aria-current={
                (url === base + '/' ? path === url : path === url || path.startsWith(url + '/'))
                  ? 'page'
                  : undefined
              }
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
export function Footer({ site, base = '' }: { site: SiteChrome; base?: string }) {
  return (
    <footer className="container">
      <div className="footer-top">
        <Link className="signature" href={siteHref(base, '/')}>
          {site.id === 'main' ? 'm.' : site.name.slice(0, 1).toLowerCase() + '.'}
        </Link>
        <p>{site.footer}</p>
        {site.id === 'main' && <Link href="/palace">Take the scenic route ↗</Link>}
      </div>
      <div className="footer-bottom">
        <span>© {site.name}</span>
        <div>
          <Link href={siteHref(base, '/')}>Home</Link>
          {site.pages.some((p) => p.path === '/about') && (
            <Link href={siteHref(base, '/about')}>About</Link>
          )}
          <Link href="/studio">Studio</Link>
          <Link href="/studio/sites">Website builder</Link>
          <Link href="/studio/examples">Examples</Link>
          <Link href="/studio/account">Account</Link>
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
      <details>
        <summary>Search all websites, pages and entry types</summary>
        {open && <ContentExplorer initialQuery={q} compact onClose={close} />}
      </details>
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
