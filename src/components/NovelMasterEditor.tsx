import { useEffect, useState } from 'react';
import type { LibraryBook } from '../types';
import { normalisePersonalTags, suggestExistingTags } from '../lib/tags';
import { ratingLabel } from '../lib/ratings';
import { normalisePublicationStatus, type PublicationStatus } from '../lib/publication-status';
import { useAppDialogs } from './AppDialogs';
import { isFinished } from '../lib/reading-status';
import { OwnerAccessError } from '../lib/owner';

export interface NovelMasterActions {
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
}
type RowProps = NovelMasterActions & {
  book: LibraryBook; duplicate: boolean; libraryTags: string[];
  standalone?: boolean;
  onBusyChange?: (busy: boolean) => void;
  onAccessExpired?: () => void;
};
function errorMessage(reason: unknown) {
  return reason instanceof Error ? reason.message : String(reason);
}
/** Each immutable record is managed independently. Edits never replace an EPUB. */
export default function NovelMasterEditor({ book, onCorrectMetadata, onCorrectPublicationStatus, onMarkCompleted, onResetProgress,
  onSaveTags, onSaveSummary, onSaveReview, onExportEpub, onDeleteNovel, duplicate, libraryTags, standalone = false, onBusyChange, onAccessExpired }: RowProps) {
  const [expanded, setExpanded] = useState(standalone);
  const [title, setTitle] = useState(book.title);
  const [author, setAuthor] = useState(book.author);
  const [rating, setRating] = useState(book.personalRating?.toString() ?? '');
  const [publicationDraft, setPublicationDraft] = useState<PublicationStatus | ''>(
    normalisePublicationStatus(book.status) || '');
  const [personalTags, setPersonalTags] = useState((book.personalTags || []).join(', '));
  const [summary, setSummary] = useState(book.userDescription || book.description || '');
  const [notes, setNotes] = useState(book.personalReview || '');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState('');
  const [resultError, setResultError] = useState(false);
  const { confirm, prompt } = useAppDialogs();
  useEffect(() => {
    if (!result) return;
    const timeout = window.setTimeout(() => setResult(''), 8000);
    return () => window.clearTimeout(timeout);
  }, [result]);
  useEffect(() => {
    setTitle(book.title); setAuthor(book.author);
    setRating(book.personalRating?.toString() ?? '');
    setPublicationDraft(normalisePublicationStatus(book.status) || '');
    setPersonalTags((book.personalTags || []).join(', '));
    setSummary(book.userDescription || book.description || '');
    setNotes(book.personalReview || '');
  }, [book.id, book.title, book.author, book.status, book.personalRating, book.personalTags,
    book.userDescription, book.description, book.personalReview]);

  async function run(action: () => Promise<void>, success: string) {
    if (busy) return;
    setBusy(true); onBusyChange?.(true); setResult(''); setResultError(false);
    try { await action(); setResult(success); }
    catch (reason) {
      setResultError(true); setResult(errorMessage(reason));
      if (reason instanceof OwnerAccessError && (reason.status === 401 || reason.status === 403)) onAccessExpired?.();
    }
    finally { setBusy(false); onBusyChange?.(false); }
  }
  const newTitle = title.trim().replace(/\s+/g, ' ');
  const newAuthor = author.trim().replace(/\s+/g, ' ');
  const metadataChanged = newTitle !== book.title || newAuthor !== book.author;
  const tags = normalisePersonalTags(personalTags, libraryTags);
  const tagsChanged = JSON.stringify(tags) !== JSON.stringify(normalisePersonalTags(book.personalTags || [], libraryTags));
  const lastTagToken = personalTags.split(/[,;|]/).at(-1)?.trim() || '';
  const tagSuggestions = suggestExistingTags(lastTagToken, libraryTags);
  const summaryChanged = summary.trim() !== (book.userDescription || book.description || '').trim();
  const reviewChanged = notes !== (book.personalReview || '') || rating !== (book.personalRating?.toString() || '');
  const editor = <>
      <div className="master-record-info">
        <span><b>ID:</b> {book.id}</span>
        <span><b>Chapters:</b> {book.chapterCount?.toLocaleString() || 'Unknown'}</span>
        <span><b>Language:</b> {book.language || 'Unknown'}</span>
        <span><b>Source status:</b> {book.status || 'Not supplied'}</span>
        {book.sourceUrl && <a href={book.sourceUrl} target="_blank" rel="noopener noreferrer">Original source</a>}
      </div>
      {duplicate && <p className="master-duplicate-guidance">This title also exists under another novel ID. Compare the records and export EPUB copies before deciding whether either is redundant. No automatic deletion or merging is performed.</p>}
      <div className="master-editor-grid">
        <div className="master-editor-group">
          <h3>Title and author</h3>
          <label htmlFor={'master-title-' + book.id}>Correct title</label>
          <input id={'master-title-' + book.id} value={title} maxLength={255} onChange={event => setTitle(event.target.value)} />
          <label htmlFor={'master-author-' + book.id}>Correct author</label>
          <input id={'master-author-' + book.id} value={author} maxLength={160} onChange={event => setAuthor(event.target.value)} />
          <button type="button" disabled={busy || !metadataChanged || !newTitle || !newAuthor}
            onClick={() => {
              void confirm({ title: 'Save corrected metadata?', message: 'Correct the title and author for “' + book.title + '”? The immutable ID, EPUB and reading data remain unchanged.', confirmLabel: 'Save changes' })
                .then(ok => { if (ok) void run(() => onCorrectMetadata(book.id, newTitle, newAuthor), 'Title and author saved'); });
            }}>Save title and author</button>
        </div>
        <div className="master-editor-group">
          <h3>Publication status</h3>
          <p>The source novel's publication state. This does not mark you as having read or finished it.</p>
          <label htmlFor={'master-publication-' + book.id}>Novel publication status</label>
          <select id={'master-publication-' + book.id} value={publicationDraft}
            onChange={event => setPublicationDraft(event.target.value as PublicationStatus | '')}>
            <option value="">Select a verified status</option>
            {(['Completed','Ongoing','Hiatus','Dropped'] as const).map(status =>
              <option key={status} value={status}>{status}</option>)}
          </select>
          <button type="button" disabled={busy || !publicationDraft ||
            (book.status === publicationDraft)}
            onClick={() => {
              void confirm({ title: 'Correct publication status?',
                message:'Update publication status for “' + book.title + '” from “' +
                  (book.status || 'Not supplied') + '” to “' + publicationDraft +
                  '”? This changes source metadata only, not your reading progress.',
                confirmLabel:'Save publication status' })
                .then(ok => { if (ok && publicationDraft) void run(
                  () => onCorrectPublicationStatus(book.id, publicationDraft),
                  'Publication status saved as ' + publicationDraft); });
            }}>Save publication status</button>
        </div>
        <div className="master-editor-group">
          <h3>Personal rating and notes</h3>
          <label htmlFor={'master-rating-' + book.id}>Rating</label>
          <select id={'master-rating-' + book.id} value={rating} onChange={event => setRating(event.target.value)}>
            <option value="">Not rated</option>
            {Array.from({ length: 10 }, (_, i) => i + 1).map(n => <option key={n} value={n}>{n}/10 · {ratingLabel(n)}</option>)}
          </select>
          <label htmlFor={'master-notes-' + book.id}>Private reading notes</label>
          <textarea id={'master-notes-' + book.id} rows={3} maxLength={10000} value={notes} onChange={event => setNotes(event.target.value)} />
          <button type="button" disabled={busy || !reviewChanged}
            onClick={() => void run(() => onSaveReview(book.id, rating ? Number(rating) : undefined, notes), 'Rating and notes saved')}>Save rating and notes</button>
        </div>
        <div className="master-editor-group">
          <h3>Tags</h3>
          <p>Imported genres: {(book.sourceTags || []).join(', ') || 'None'} (read only)</p>
          <label htmlFor={'master-tags-' + book.id}>Personal tags (comma-separated)</label>
          <textarea id={'master-tags-' + book.id} rows={3} maxLength={3000} value={personalTags} onChange={event => setPersonalTags(event.target.value)} />
          {tagSuggestions.length > 0 && <div className="master-tag-suggestions" role="group" aria-label="Existing tag suggestions">
            <span>Use an existing tag</span>
            <div>{tagSuggestions.map(label => <button type="button" key={label}
              onClick={() => setPersonalTags(current => {
                const i = Math.max(current.lastIndexOf(','), current.lastIndexOf(';'), current.lastIndexOf('|'));
                return (i >= 0 ? current.slice(0, i + 1) + ' ' : '') + label;
              })}>{label}</button>)}</div>
          </div>}
          <button type="button" disabled={busy || !tagsChanged}
            onClick={() => {
              void confirm({ title: 'Save personal tags?', message: 'Save tags for “' + book.title + '”? Imported genres remain untouched.', confirmLabel: 'Save tags' })
                .then(ok => { if (ok) void run(() => onSaveTags(book.id, tags), 'Personal tags saved'); });
            }}>Save personal tags</button>
        </div>
        <div className="master-editor-group">
          <h3>Synopsis</h3>
          <label htmlFor={'master-summary-' + book.id}>Personal synopsis override</label>
          <textarea id={'master-summary-' + book.id} rows={5} maxLength={24000} value={summary} onChange={event => setSummary(event.target.value)} />
          <p>Saved privately and synchronised when connected; the original imported synopsis is preserved.</p>
          <button type="button" disabled={busy || !summaryChanged}
            onClick={() => {
              void confirm({ title: 'Save synopsis?', message: '“' + book.title + '”', confirmLabel: 'Save synopsis' })
                .then(ok => { if (ok) void run(() => onSaveSummary(book.id, summary), 'Synopsis saved'); });
            }}>Save synopsis</button>
        </div>
      </div>
      <div className="master-reading-controls">
        <div><h3>Reading progress</h3><p>{book.progress > 0 ? Math.round(book.progress) + '% complete' : 'Not started'}{book.currentChapterNumber ? ' · Chapter ' + book.currentChapterNumber : ''}. Notes, ratings and the EPUB are unaffected by these actions.</p></div>
        <button type="button" disabled={busy || isFinished(book)}
          onClick={() => {
            void confirm({ title: 'Mark as completed?', message: '“' + book.title + '”', confirmLabel: 'Mark completed' })
              .then(ok => { if (ok) void run(() => onMarkCompleted(book.id), 'Marked as completed'); });
          }}>Mark as completed</button>
        <button type="button" className="master-danger-outline" disabled={busy || (book.progress === 0 && !book.lastCfi && !book.currentChapter)}
          onClick={() => {
            void (async () => {
              if (!await confirm({ title: 'Reset reading progress?', message: 'Reset the saved reading position for “' + book.title + '”? A blank position will synchronise when connected.', destructive: true, confirmLabel: 'Continue' })) return;
              if (await prompt({ title: 'Confirm progress reset', requiredText: 'RESET PROGRESS', confirmLabel: 'Reset progress', destructive: true }) !== 'RESET PROGRESS') return;
              await run(() => onResetProgress(book.id), 'Reading progress reset');
            })();
          }}>Reset progress</button>
        <button type="button" disabled={busy} onClick={() => void run(() => onExportEpub(book.id), 'EPUB export initiated; verify the download before deleting')}>Export EPUB backup</button>
        <button type="button" className="master-danger-outline" disabled={busy}
          onClick={() => void run(() => onDeleteNovel(book.id), 'Opening protected deletion confirmation')}>Delete this copy…</button>
      </div>
      {result && <p className={'master-result' + (resultError ? ' is-error' : '')}
        role={resultError ? 'alert' : 'status'}>{result}</p>}
  </>;
  if (standalone) return <div className="novel-master-editor">{editor}</div>;
  return <>
    <tr className={expanded ? 'master-record-active' : ''}>
      <td><strong>{book.title}</strong>
        <small title={book.id}>{book.cloud ? 'Hosted' : 'Local only'} · {book.id}</small>
        {duplicate && <small className="master-duplicate">Possible local/hosted duplicate, both preserved</small>}
      </td>
      <td>{book.cloud ? 'Private cloud' : 'This browser'}{book.progressUpdatedAt && book.pendingProgressSync ? <small>Progress awaiting sync</small> : null}</td>
      <td>{isFinished(book) ? 'Finished' : book.progress > 0 ? 'Reading' : 'Not started'}
        {book.progress > 0 && <small>{Math.round(book.progress)}% · {book.currentChapter || 'Position saved'}</small>}
      </td>
      <td>{book.personalRating ? book.personalRating + '/10 · ' + ratingLabel(book.personalRating) : 'Not rated'}</td>
      <td><div className="master-record-actions">
        <button type="button" className="master-manage" aria-expanded={expanded}
          aria-controls={'master-edit-' + book.id} onClick={() => setExpanded(value => !value)}>
          {expanded ? 'Close controls' : 'Manage novel'}
        </button>
        {duplicate && <button type="button" className="master-danger-outline"
          disabled={busy} title="Opens protected deletion with an EPUB backup step"
          onClick={() => void run(() => onDeleteNovel(book.id), 'Opening protected deletion confirmation')}>
          Delete copy…
        </button>}
        {!expanded && result && <span className={'master-row-notice' + (resultError ? ' is-error' : '')}
          role={resultError ? 'alert' : 'status'}>{result}</span>}
      </div></td>
    </tr>
    {expanded && <tr className="master-expanded-row" id={'master-edit-' + book.id}><td colSpan={5}>
      {editor}
    </td></tr>}
  </>;
}
