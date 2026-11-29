import { useEffect, useRef, useState } from 'react';
import { CopyPlus, FilePlus, FileText, Search, Star, Trash2, Undo2, X } from 'lucide-react';
import { useMediaQuery } from '../hooks/useMediaQuery';
import { ConfirmDialog } from './ConfirmDialog';
import { isComposingKey } from '../lib/keyboard';

// Tailwind's `md` — above it the sidebar is a static panel, below it a drawer
const MD = '(min-width: 768px)';
const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex="-1"])';

const MINUTE = 60_000, HOUR = 60 * MINUTE, DAY = 24 * HOUR;

/** "just now" / "5m ago" / "3h ago" / "2d ago" / a date beyond a week */
function timeAgo(ts: number): string {
  const diff = Date.now() - ts;
  if (diff < MINUTE) return 'just now';
  if (diff < HOUR) return `${Math.floor(diff / MINUTE)}m ago`;
  if (diff < DAY) return `${Math.floor(diff / HOUR)}h ago`;
  if (diff < 7 * DAY) return `${Math.floor(diff / DAY)}d ago`;
  return new Date(ts).toLocaleDateString();
}
import type { DocMeta } from '../interfaces';

interface SidebarProps {
  docs: DocMeta[];
  activeId: string;
  onActivate: (id: string) => void;
  onCreate: () => void | Promise<void>;
  onRename: (id: string, title: string) => void;
  onDelete: (id: string) => void;
  trashed: DocMeta[];
  trashOpen: boolean;
  onTrashOpenChange: (open: boolean) => void;
  onRestore: (id: string) => void;
  onPurge: (id: string) => void;
  onEmptyTrash: () => void;
  onDuplicate: (id: string) => void;
  /** Documents kept within reach, shown above the rest */
  starred: DocMeta[];
  onToggleStar: (id: string, starred: boolean) => void;
  starredHasMore: boolean;
  onLoadMoreStarred: () => void;
  isLoadingMoreStarred: boolean;
  /** Search runs against the server, so the box is the store's, not ours */
  search: string;
  onSearchChange: (value: string) => void;
  /** How many documents match in total, which can exceed the ones loaded */
  total: number | null;
  hasMore: boolean;
  onLoadMore: () => void;
  isLoadingMore: boolean;
  trashHasMore: boolean;
  onLoadMoreTrash: () => void;
  isLoadingMoreTrash: boolean;
  /** Below `md` the sidebar is an overlay drawer that starts closed */
  open: boolean;
  onClose: () => void;
}

/** Fetches the next page. The list is long enough that it isn't all here. */
function LoadMore({ onClick, busy, label }: { onClick: () => void; busy: boolean; label: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={busy}
      className="my-1 w-full rounded-lg px-2 py-1.5 text-[11px] font-medium text-notion-muted transition-colors hover:bg-notion-hover disabled:opacity-60 dark:text-[#9aa0a6] dark:hover:bg-[#2d2f31]"
    >
      {busy ? 'Loading…' : label}
    </button>
  );
}

export function Sidebar({
  docs, activeId, onActivate, onCreate, onRename, onDelete, onDuplicate,
  starred, onToggleStar, starredHasMore, onLoadMoreStarred, isLoadingMoreStarred,
  trashed, trashOpen, onTrashOpenChange, onRestore, onPurge, onEmptyTrash,
  search, onSearchChange, total, hasMore, onLoadMore, isLoadingMore,
  trashHasMore, onLoadMoreTrash, isLoadingMoreTrash,
  open, onClose,
}: SidebarProps) {
  const [editing, setEditing] = useState<{ row: string; id: string } | null>(null);
  const [editValue, setEditValue] = useState('');
  // { id } confirms one document, 'all' confirms emptying the trash
  const [pendingPurge, setPendingPurge] = useState<DocMeta | 'all' | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const panelRef = useRef<HTMLElement>(null);
  const returnFocusRef = useRef<HTMLElement | null>(null);
  const isDrawer = !useMediaQuery(MD);

  useEffect(() => {
    if (editing) inputRef.current?.select();
  }, [editing]);

  useEffect(() => {
    if (!open) return;
    const handler = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', handler);
    return () => document.removeEventListener('keydown', handler);
  }, [open, onClose]);

  // A closed drawer is only moved off-screen, so without `inert` its controls
  // stay in the tab order and keyboard users land on an invisible panel.
  useEffect(() => {
    const panel = panelRef.current;
    if (panel) panel.inert = isDrawer && !open;
  }, [isDrawer, open]);

  // Move focus into the drawer when it opens, and back to whatever opened it
  useEffect(() => {
    if (!isDrawer) return;
    if (open) {
      returnFocusRef.current = document.activeElement as HTMLElement | null;
      panelRef.current?.focus();
    } else {
      returnFocusRef.current?.focus();
      returnFocusRef.current = null;
    }
  }, [isDrawer, open]);

  // Keep Tab inside the drawer while it's open (it covers the page)
  const onPanelKeyDown = (e: React.KeyboardEvent) => {
    if (!isDrawer || !open || e.key !== 'Tab') return;
    const items = panelRef.current?.querySelectorAll<HTMLElement>(FOCUSABLE);
    if (!items?.length) return;
    const first = items[0];
    const last = items[items.length - 1];
    const active = document.activeElement;
    if (e.shiftKey && (active === first || active === panelRef.current)) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && active === last) {
      e.preventDefault();
      first.focus();
    }
  };

  const startEdit = (doc: DocMeta, row: string, e: React.SyntheticEvent) => {
    e.stopPropagation();
    setEditing({ row, id: doc.id });
    setEditValue(doc.title.trim() || 'Untitled');
  };

  const commitEdit = () => {
    if (!editing) return;
    onRename(editing.id, editValue.trim() || 'Untitled');
    setEditing(null);
  };

  /**
   * The rename input unmounts when a rename ends, which would drop keyboard
   * focus to <body>. When the rename was finished from the keyboard, hand
   * focus back to the row's name button instead.
   */
  const refocusRow = useRef<string | null>(null);
  useEffect(() => {
    if (editing || !refocusRow.current) return;
    const row = refocusRow.current;
    refocusRow.current = null;
    const buttons = panelRef.current?.querySelectorAll<HTMLElement>('[data-row]') ?? [];
    [...buttons].find((el) => el.dataset.row === row)?.focus();
  }, [editing]);

  /**
   * One document in the list. A document can be listed under more than one
   * group, so `group` separates the two copies — as React keys and as the
   * thing being renamed.
   */
  const documentRow = (doc: DocMeta, group: 'starred' | 'all') => {
    const row = `${group}-${doc.id}`;
    const name = doc.title.trim() || 'Untitled';
    const isEditing = editing?.row === row;

    return (
      <div
        key={row}
        className={`sidebar-item group ${doc.id === activeId ? 'active' : ''}`}
        onClick={() => !isEditing && onActivate(doc.id)}
        onDoubleClick={(e) => startEdit(doc, row, e)}
      >
        <FileText size={13} className="flex-shrink-0 opacity-50" />

        {isEditing ? (
          <input
            ref={inputRef}
            value={editValue}
            onChange={(e) => setEditValue(e.target.value)}
            onBlur={commitEdit}
            onKeyDown={(e) => {
              if (isComposingKey(e)) return;
              if (e.key !== 'Enter' && e.key !== 'Escape') return;
              refocusRow.current = row;
              if (e.key === 'Enter') commitEdit();
              else setEditing(null);
            }}
            onClick={(e) => e.stopPropagation()}
            className="sidebar-rename-input"
          />
        ) : (
          // A real button so the list works from the keyboard: Tab reaches each
          // document, Enter/Space opens it (the click bubbles to the row) and
          // F2 renames it, matching double-click.
          <button
            type="button"
            data-row={row}
            aria-current={doc.id === activeId ? 'page' : undefined}
            onKeyDown={(e) => { if (e.key === 'F2') startEdit(doc, row, e); }}
            className="sidebar-item-name"
          >
            {name}
          </button>
        )}

        {!isEditing && (
          <button
            type="button"
            title={doc.starred ? 'Remove star' : 'Star'}
            aria-label={doc.starred ? `Remove star from ${name}` : `Star ${name}`}
            aria-pressed={doc.starred === true}
            onClick={(e) => { e.stopPropagation(); onToggleStar(doc.id, !doc.starred); }}
            className={`sidebar-star-btn ${doc.starred ? 'starred' : ''}`}
          >
            <Star size={12} fill={doc.starred ? 'currentColor' : 'none'} />
          </button>
        )}

        {!isEditing && (
          <button
            type="button"
            title="Duplicate"
            aria-label={`Duplicate ${name}`}
            onClick={(e) => { e.stopPropagation(); onDuplicate(doc.id); }}
            className="sidebar-delete-btn"
          >
            <CopyPlus size={12} />
          </button>
        )}

        {!isEditing && (
          <button
            type="button"
            title="Delete"
            aria-label={`Delete ${name}`}
            onClick={(e) => { e.stopPropagation(); onDelete(doc.id); }}
            className="sidebar-delete-btn"
          >
            <Trash2 size={12} />
          </button>
        )}
      </div>
    );
  };

  // The server returns them newest first and already matching the search
  const isSearching = search.trim().length > 0;

  const isEmptyState =
    !isSearching &&
    docs.length === 1 &&
    (!docs[0].title || docs[0].title === 'Untitled');

  return (
    <>
      {/* Backdrop — drawer only exists below md */}
      {open && (
        <div
          className="fixed inset-x-0 bottom-0 top-[52px] z-40 bg-black/40 md:hidden"
          onClick={onClose}
          aria-hidden="true"
        />
      )}

      {pendingPurge && (
        <ConfirmDialog
          destructive
          title={pendingPurge === 'all' ? 'Empty the trash?' : 'Delete forever?'}
          message={
            pendingPurge === 'all'
              ? `${trashed.length} document${trashed.length === 1 ? '' : 's'} will be deleted permanently. This can't be undone.`
              : `"${pendingPurge.title.trim() || 'Untitled'}" will be deleted permanently. This can't be undone.`
          }
          confirmLabel={pendingPurge === 'all' ? 'Empty trash' : 'Delete forever'}
          onConfirm={() => {
            if (pendingPurge === 'all') onEmptyTrash();
            else onPurge(pendingPurge.id);
            setPendingPurge(null);
          }}
          onCancel={() => setPendingPurge(null)}
        />
      )}

      <aside
        ref={panelRef}
        // Dialog semantics only while it's an overlay; on desktop it's a plain panel
        role={isDrawer ? 'dialog' : undefined}
        aria-modal={isDrawer ? true : undefined}
        aria-label={isDrawer ? 'Documents' : undefined}
        tabIndex={isDrawer ? -1 : undefined}
        onKeyDown={onPanelKeyDown}
        // h-auto so the drawer's height comes from its top/bottom insets; the
        // .sidebar class's h-full would run it past the bottom of the screen
        // and push the trash toggle out of reach.
        className={`sidebar fixed bottom-0 left-0 top-[52px] z-50 h-auto transition-transform duration-200 outline-none md:static md:z-auto md:h-full md:translate-x-0 md:transition-none ${
          open ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
      <div className="sidebar-header">
        <span className="text-xs font-semibold uppercase tracking-widest text-notion-muted dark:text-[#5f6368]">
          {trashOpen ? <>Trash{trashed.length > 0 && <>&nbsp;·&nbsp;{trashed.length}</>}</> : <>Documents{!isEmptyState && <>&nbsp;·&nbsp;{total ?? docs.length}</>}</>}
        </span>
        <div className="flex items-center gap-1">
          {!trashOpen ? (
            <button type="button" title="New document" onClick={() => { void onCreate(); }} className="sidebar-new-btn">
              <FilePlus size={15} />
            </button>
          ) : (
            trashed.length > 0 && (
              <button
                type="button"
                title="Empty trash"
                onClick={() => setPendingPurge('all')}
                className="px-1.5 py-0.5 rounded text-[11px] font-medium text-notion-muted dark:text-[#9aa0a6] hover:bg-notion-hover dark:hover:bg-[#2d2f31] hover:text-red-600 dark:hover:text-red-400 transition-colors"
              >
                Empty
              </button>
            )
          )}
          <button type="button" title="Close documents" onClick={onClose} className="sidebar-new-btn md:hidden">
            <X size={15} />
          </button>
        </div>
      </div>

      {!trashOpen && (
      <div className="sidebar-search-wrap">
        <Search size={12} className="sidebar-search-icon" />
        <input
          type="text"
          placeholder="Search documents…"
          aria-label="Search documents"
          value={search}
          onChange={(e) => onSearchChange(e.target.value)}
          className="sidebar-search"
        />
      </div>
      )}

      <nav className="flex-1 overflow-y-auto py-1 px-1">
        {trashOpen ? (
          trashed.length === 0 ? (
            <div className="sidebar-empty">
              <Trash2 size={22} className="mb-2 opacity-30" />
              <p className="text-xs font-medium">Trash is empty</p>
              <p className="text-[11px] opacity-60 text-center leading-snug mt-1">
                Deleted documents can be restored from here
              </p>
            </div>
          ) : (
            <>
            {trashed.map((doc) => (
              <div key={doc.id} className="sidebar-item group">
                <Trash2 size={13} className="flex-shrink-0 opacity-50" />
                <span className="flex-1 truncate">{doc.title.trim() || 'Untitled'}</span>
                {doc.deletedAt && (
                  <span
                    className="flex-shrink-0 text-[10px] text-notion-muted dark:text-[#5f6368] group-hover:hidden"
                    title={`Deleted ${new Date(doc.deletedAt).toLocaleString()}`}
                  >
                    {timeAgo(doc.deletedAt)}
                  </span>
                )}
                <button
                  type="button"
                  title="Restore"
                  aria-label={`Restore ${doc.title.trim() || 'Untitled'}`}
                  onClick={() => onRestore(doc.id)}
                  className="sidebar-delete-btn"
                >
                  <Undo2 size={12} />
                </button>
                <button
                  type="button"
                  title="Delete forever"
                  aria-label={`Delete ${doc.title.trim() || 'Untitled'} forever`}
                  onClick={() => setPendingPurge(doc)}
                  className="sidebar-delete-btn"
                >
                  <X size={12} />
                </button>
              </div>
            ))}
            {trashHasMore && (
              <LoadMore onClick={onLoadMoreTrash} busy={isLoadingMoreTrash} label="Show older" />
            )}
            </>
          )
        ) : isEmptyState ? (
          <div className="sidebar-empty">
            <FileText size={28} className="mb-2 opacity-30" />
            <p className="text-xs font-medium mb-1">No documents yet</p>
            <p className="text-[11px] opacity-60 text-center leading-snug">
              Click <strong>+</strong> to create your first document
            </p>
          </div>
        ) : docs.length === 0 ? (
          <div className="sidebar-empty">
            <Search size={22} className="mb-2 opacity-30" />
            <p className="text-xs font-medium">No matches</p>
          </div>
        ) : (
          <>
          {/* Starred, above the rest. Hidden while searching: the search
              already runs over every document, starred ones included, and two
              sets of results for one query reads as a bug. */}
          {!isSearching && starred.length > 0 && (
            <>
              <p className="sidebar-group-heading">
                <Star size={10} className="flex-shrink-0" />
                Starred
              </p>
              {starred.map((doc) => documentRow(doc, 'starred'))}
              {starredHasMore && (
                <LoadMore
                  onClick={onLoadMoreStarred}
                  busy={isLoadingMoreStarred}
                  label="Show more starred"
                />
              )}
              <p className="sidebar-group-heading">All documents</p>
            </>
          )}
          {docs.map((doc) => documentRow(doc, 'all'))}
          {hasMore && (
            <LoadMore
              onClick={onLoadMore}
              busy={isLoadingMore}
              label={total === null ? 'Show more' : `Show more (${total - docs.length} left)`}
            />
          )}
          </>
        )}
      </nav>

      <div className="border-t border-notion-border dark:border-[#3c4043] p-1">
        <button
          type="button"
          onClick={() => onTrashOpenChange(!trashOpen)}
          aria-pressed={trashOpen}
          title={trashOpen ? 'Back to documents' : 'Trash'}
          className="w-full flex items-center gap-2 px-2 py-1.5 rounded text-xs text-notion-muted dark:text-[#9aa0a6] hover:bg-notion-hover dark:hover:bg-[#2d2f31] hover:text-notion-text dark:hover:text-[#e8eaed] transition-colors"
        >
          {trashOpen ? <FileText size={13} /> : <Trash2 size={13} />}
          {trashOpen ? 'Back to documents' : 'Trash'}
          {!trashOpen && trashed.length > 0 && <span className="ml-auto opacity-70">{trashed.length}</span>}
        </button>
      </div>
    </aside>
    </>
  );
}
