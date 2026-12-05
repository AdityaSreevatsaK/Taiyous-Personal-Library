import { Fragment, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { AlertTriangle, Check, LockKeyhole, Search, ShieldCheck, ShieldOff, Trash2 } from 'lucide-react';
import type { LibraryBook, ReaderTheme } from '../types';
import { tagCounts } from '../lib/tags';
import type { PublicationStatus } from '../lib/publication-status';
import { useAppDialogs } from './AppDialogs';
import { getOwnerStatus, ownerPost, type OwnerStatus } from '../lib/owner';
import UsageDashboard from './UsageDashboard';
import BookRow from './NovelMasterEditor';
import './master-controls.css';

interface Props {
  books: LibraryBook[];
  cachedEpubIds: string[];
  theme: ReaderTheme;
  onExit: () => void;
  onClearOffline: () => Promise<{ removed: number; kept: number }>;
  onSaveRating: (id: string, rating: number | undefined) => Promise<void>;
  onCorrectMetadata: (id: string, title: string, author: string) => Promise<void>;
  onCorrectPublicationStatus: (id: string, status: PublicationStatus) => Promise<void>;
  onMarkCompleted: (id: string) => Promise<void>;
  onResetProgress: (id: string) => Promise<void>;
  onSaveTags: (id: string, tags: string[]) => Promise<void>;
  onSaveSummary: (id: string, summary: string) => Promise<void>;
  onSaveReview: (id: string, rating: number | undefined, notes: string) => Promise<void>;
  onExportEpub: (id: string) => Promise<void>;
  onDeleteNovel: (id: string) => Promise<void>;
  staleCount: number;
  onArchiveStale: () => Promise<number>;
}
function errorMessage(reason: unknown) {
  return reason instanceof Error ? reason.message : String(reason);
}

export default function MasterControls({
  books, cachedEpubIds, theme, onExit, onClearOffline, onSaveRating, onCorrectMetadata, onCorrectPublicationStatus,
  onMarkCompleted, onResetProgress, onSaveTags, onSaveSummary, onSaveReview, onExportEpub,
  onDeleteNovel, staleCount, onArchiveStale,
}: Props) {
  const [section, setSection] = useState<'analytics' | 'management'>('analytics');
  const [status, setStatus] = useState<OwnerStatus | null>(null);
  const { confirm, prompt } = useAppDialogs();
  const [passphrase, setPassphrase] = useState('');
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [search, setSearch] = useState('');
  const [visibleCount, setVisibleCount] = useState(25);
  const loadMoreRef = useRef<HTMLTableRowElement | null>(null);
  useEffect(() => {
    if (!message) return;
    const timeout = window.setTimeout(() => setMessage(''), 8000);
    return () => window.clearTimeout(timeout);
  }, [message]);
  useEffect(() => {
    // Analytics never needs an Owner grant, or even an Owner status request.
    if (section !== 'management') return;
    let active = true;
    void getOwnerStatus().then(value => { if (active) setStatus(value); })
      .catch(reason => { if (active) setError('Owner access unavailable: ' + errorMessage(reason)); });
    const timer = window.setInterval(() => {
      setStatus(prev => prev?.unlocked && prev.expiresAt && prev.expiresAt <= Date.now()
        ? { ...prev, unlocked:false } : prev);
    }, 5000);
    return () => { active = false; window.clearInterval(timer); };
  }, [section]);

  const libraryTags = useMemo(() => tagCounts(books).map(({tag}) => tag), [books]);
  const list = useMemo(() => books.filter(book =>
    (book.title + ' ' + book.author + ' ' + book.id).toLocaleLowerCase().includes(search.trim().toLocaleLowerCase()))
    .sort((a,b)=>a.title.localeCompare(b.title, undefined, { numeric:true })), [books,search]);
  // Render 25 records initially and add 25 when the reader reaches the 15th
  // visible row. Unlike page buttons, no scroll-position reset is required.
  const onPage = list.slice(0, visibleCount);
  useEffect(() => {
    const target = loadMoreRef.current;
    if (!target || visibleCount >= list.length) return;
    if (typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(entries => {
      if (entries.some(entry => entry.isIntersecting)) {
        setVisibleCount(previous => Math.min(list.length, previous + 25));
      }
    }, { rootMargin: '0px 0px 200px 0px' });
    observer.observe(target);
    return () => observer.disconnect();
  }, [visibleCount, list.length, search, status?.unlocked]);
  const cached = books.filter(book => cachedEpubIds.includes(book.id));
  const hostedCached = cached.filter(book=>book.cloud).length;
  const localOnlyCached = cached.filter(book=>!book.cloud).length;
  const duplicateKeys = useMemo(() => {
    const keys = new Map<string, { hosted: boolean; local: boolean }>();
    for (const book of books) {
      const key = JSON.stringify([book.title.normalize('NFKC').trim().toLocaleLowerCase(),
        book.author.normalize('NFKC').trim().toLocaleLowerCase()]);
      const found = keys.get(key) || { hosted: false, local: false };
      if (book.cloud) found.hosted = true; else found.local = true;
      keys.set(key, found);
    }
    return new Set([...keys].filter(([, pair]) => pair.hosted && pair.local).map(([key]) => key));
  }, [books]);
  const isDuplicate = (book: LibraryBook) => duplicateKeys.has(JSON.stringify([
    book.title.normalize('NFKC').trim().toLocaleLowerCase(),
    book.author.normalize('NFKC').trim().toLocaleLowerCase(),
  ]));

  async function unlock(event: FormEvent) {
    event.preventDefault(); if (busy) return;
    setError(''); setBusy(true);
    try {
      const result = await ownerPost('unlock',passphrase);
      setStatus(result); setPassphrase('');
    } catch (reason) { setError(errorMessage(reason)); }
    finally { setBusy(false); }
  }
  async function lock() {
    setBusy(true);setMessage('');
    try { setStatus(await ownerPost('lock')); }
    catch (reason) { setError(errorMessage(reason)); }
    finally { setBusy(false); }
  }
  async function clearSafeCache() {
    if (busy || !hostedCached) return;
    if (!await confirm({ title: 'Remove verified downloads?', message: 'Only hosted EPUB downloads verified in your cloud will be removed. Private novels, reading progress, notes and local-only EPUBs remain.', destructive: true, confirmLabel: 'Continue' })) return;
    const typed = await prompt({ title: 'Confirm bulk removal', requiredText: 'REMOVE DOWNLOADS',
      copyableRequiredText: true, destructive: true, confirmLabel: 'Remove downloads' });
    if (typed !== 'REMOVE DOWNLOADS') return;
    setBusy(true); setError(''); setMessage('');
    try {
      await ownerPost('verify');
      const {removed,kept} = await onClearOffline();
      setMessage(removed + ' hosted EPUB downloads removed; ' + kept + ' copies preserved (unverified, missing or local-only).');
    } catch (reason) {
      setError(errorMessage(reason));
      if (/locked|expired|owner/i.test(errorMessage(reason))) setStatus(prev=>prev ? {...prev,unlocked:false}:null);
    } finally { setBusy(false); }
  }

  return <section className={`master-controls theme-${theme}`} aria-labelledby="master-title">
    <header className="master-header">
      <div>
        <span className="section-overline">YOUR LIBRARY OVERVIEW</span>
        <h1 id="master-title">Master Controls</h1>
        <p>Explore on-device reading analytics without a password, or unlock Library management for protected changes.</p>
      </div>
      <button type="button" className="master-back" onClick={onExit}>Back to library</button>
    </header>
    <nav className="master-subnavigation" aria-label="Master Controls sections">
      <button type="button" className={section === 'analytics' ? 'is-active' : ''}
        aria-current={section === 'analytics' ? 'page' : undefined}
        onClick={() => setSection('analytics')}>Analytics</button>
      <button type="button" className={section === 'management' ? 'is-active' : ''}
        aria-current={section === 'management' ? 'page' : undefined}
        onClick={() => setSection('management')}>Library management</button>
    </nav>
    {section === 'analytics' ? <UsageDashboard books={books} /> : <>
    {!status && !error && <p role="status">Checking server-side Owner access…</p>}
    {status && !status.configured && <p className="master-warning" role="alert">
      Owner mode is not configured. Set <code>TAIYOU_OWNER_PASSPHRASE</code> as a Cloudflare Production Secret (16+ characters) and sign in with the owning Hugging Face account.
    </p>}
    {status?.configured && !status.unlocked && <form className="master-unlock" onSubmit={event=>void unlock(event)}>
      <LockKeyhole size={25} aria-hidden="true"/>
      <h2>Unlock Master Controls</h2>
      <p>Enter your independent Owner passphrase. It is checked by the server, not stored in your browser. Access expires automatically after 10 minutes.</p>
      <label htmlFor="master-owner-password">Owner passphrase</label>
      <input id="master-owner-password" type="password" autoComplete="off"
        value={passphrase} maxLength={256} onChange={event=>setPassphrase(event.target.value)}/>
      <button type="submit" disabled={busy || passphrase.length < 16}>
        <ShieldCheck size={16}/> {busy ? 'Checking…' : 'Unlock controls'}
      </button>
    </form>}
    {error && <p className="master-warning" role="alert"><AlertTriangle size={16}/>{error}</p>}
    {message && <p className="master-success" role="status"><Check size={16}/>{message}</p>}
    {status?.unlocked && <>
      <div className="master-unlocked"><ShieldCheck size={16} /> Owner access verified
        <button type="button" disabled={busy} onClick={()=>void lock()}><ShieldOff size={16}/> Lock now</button>
      </div>
      <section className="master-panel" aria-labelledby="master-offline-heading">
        <h2 id="master-offline-heading">Offline storage</h2>
        <p>Stored on this device: <strong>{cached.length} EPUBs</strong>, including {hostedCached} hosted copies and {localOnlyCached} local-only copies. Local-only files and downloads without a verifiable cloud backup are always kept.</p>
        <button type="button" className="master-danger" disabled={busy || !hostedCached}
          onClick={()=>void clearSafeCache()}><Trash2 size={17}/> Remove verified offline downloads</button>
        <small>Deletion affects EPUB files in this browser only, not your cloud library or reading progress. Each hosted backup is verified first.</small>
      </section>
      {staleCount > 0 && <section className="master-panel" aria-labelledby="master-stale-heading">
        <h2 id="master-stale-heading">Historical browser records</h2>
        <p>{staleCount} old entries are absent from the verified cloud catalogue and have no EPUB saved here. They are hidden, but their annotations remain on this device.</p>
        <button type="button" className="master-archive-button" disabled={busy} onClick={() => {
          void (async () => {
            if (!await confirm({ title: 'Back up and archive records?', message: 'Export a JSON backup, then archive only records absent from your live cloud catalogue that have no local EPUB. No EPUB or cloud data is deleted.', confirmLabel: 'Back up and archive' })) return;
          setBusy(true); setError(''); setMessage('');
          void onArchiveStale().then(count => setMessage(count + ' historical records archived safely. Their metadata and progress remain recoverable from the exported JSON and browser archive.'))
            .catch(reason => setError(errorMessage(reason))).finally(() => setBusy(false));
          })();
        }}>Back up and archive {staleCount} stale records</button>
      </section>}
      <section className="master-panel" aria-labelledby="master-records-heading">
        <div className="master-record-heading"><div><h2 id="master-records-heading">Manage novel records</h2>
          <p>Expand a novel to edit titles, authors, publication status, ratings, private notes, tags and progress. Hosted metadata corrections use an Owner-authorised, revision-safe catalogue commit; EPUBs remain unchanged.</p>
          {duplicateKeys.size > 0 && <p className="master-duplicate-guidance">Potential local/hosted duplicates detected. Both IDs and EPUB copies remain preserved. Export and compare before considering removal.</p>}</div>
          <label className="master-search"><Search size={16}/><input aria-label="Search master records"
            value={search} placeholder="Search title, author or ID…" onChange={event=>{setSearch(event.target.value);setVisibleCount(25);}} /></label>
        </div>
        <div className="master-table-scroller">
          <table><thead><tr><th>Novel</th><th>Storage</th><th>Reading</th><th>Rating</th><th>Actions</th></tr></thead>
          <tbody>{onPage.map((book, index) => <Fragment key={book.id}>
            <BookRow book={book} libraryTags={libraryTags} duplicate={isDuplicate(book)}
              onSaveRating={onSaveRating} onCorrectMetadata={onCorrectMetadata}
              onCorrectPublicationStatus={onCorrectPublicationStatus}
              onMarkCompleted={onMarkCompleted} onResetProgress={onResetProgress}
              onSaveTags={onSaveTags} onSaveSummary={onSaveSummary}
              onSaveReview={onSaveReview} onExportEpub={onExportEpub}
              onDeleteNovel={onDeleteNovel}/>
            {index === Math.max(0, onPage.length - 11) && visibleCount < list.length &&
              <tr className="master-lazy-trigger" ref={loadMoreRef} aria-hidden="true"><td colSpan={5} /></tr>}
          </Fragment>)}</tbody></table>
        </div>
        {!list.length && <p>No matching records.</p>}
        <div className="master-pages" role="status" aria-live="polite">
          <span>Showing {onPage.length} of {list.length} records{onPage.length < list.length ? ' · More load as you scroll' : ''}</span>
          {onPage.length < list.length && <button type="button" onClick={() => setVisibleCount(n => Math.min(list.length, n + 25))}>Load more</button>}
        </div>
      </section>
    </>}
    </>}
  </section>;
}
