import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, within } from '@testing-library/react';
import { Sidebar } from './Sidebar';
import type { DocMeta } from '../interfaces';

const doc = (id: string, title: string, starred = false): DocMeta => ({
  id,
  title,
  updatedAt: Date.now(),
  ...(starred ? { starred: true } : {}),
});

function renderSidebar(overrides: Partial<Parameters<typeof Sidebar>[0]> = {}) {
  const props = {
    docs: [doc('d1', 'Budget'), doc('d2', 'Holiday')],
    activeId: 'd1',
    onActivate: vi.fn(),
    onCreate: vi.fn(),
    onRename: vi.fn(),
    onDelete: vi.fn(),
    onDuplicate: vi.fn(),
    starred: [] as DocMeta[],
    onToggleStar: vi.fn(),
    starredHasMore: false,
    onLoadMoreStarred: vi.fn(),
    isLoadingMoreStarred: false,
    trashed: [] as DocMeta[],
    trashOpen: false,
    onTrashOpenChange: vi.fn(),
    onRestore: vi.fn(),
    onPurge: vi.fn(),
    onEmptyTrash: vi.fn(),
    search: '',
    onSearchChange: vi.fn(),
    total: 2,
    hasMore: false,
    onLoadMore: vi.fn(),
    isLoadingMore: false,
    trashHasMore: false,
    onLoadMoreTrash: vi.fn(),
    isLoadingMoreTrash: false,
    open: true,
    onClose: vi.fn(),
    ...overrides,
  };
  render(<Sidebar {...props} />);
  return props;
}

/** The rows, in the order the sidebar lists them */
const rowTitles = () =>
  [...document.querySelectorAll('.sidebar-item')].map((row) => row.textContent?.trim());

describe('Sidebar starring', () => {
  it('stars an unstarred document', () => {
    const props = renderSidebar();
    fireEvent.click(screen.getByRole('button', { name: 'Star Budget' }));
    expect(props.onToggleStar).toHaveBeenCalledWith('d1', true);
  });

  it('unstars one that is already starred', () => {
    const starred = doc('d1', 'Budget', true);
    const props = renderSidebar({ docs: [starred, doc('d2', 'Holiday')], starred: [starred] });

    // Two copies are listed — the starred group and the full list
    const buttons = screen.getAllByRole('button', { name: 'Remove star from Budget' });
    expect(buttons).toHaveLength(2);
    expect(buttons[0]).toHaveProperty('ariaPressed', 'true');

    fireEvent.click(buttons[0]!);
    expect(props.onToggleStar).toHaveBeenCalledWith('d1', false);
  });

  it('lists the starred documents above the rest, under their own heading', () => {
    const starred = doc('d2', 'Holiday', true);
    renderSidebar({ docs: [doc('d1', 'Budget'), starred], starred: [starred] });

    expect(screen.getByText('Starred')).toBeTruthy();
    expect(screen.getByText('All documents')).toBeTruthy();
    // Starred first, then the whole list — the starred one appears in both
    expect(rowTitles()).toEqual(['Holiday', 'Budget', 'Holiday']);
  });

  it('hides the starred group while searching', () => {
    const starred = doc('d2', 'Holiday', true);
    renderSidebar({ docs: [starred], starred: [starred], search: 'hol' });

    // The search already covers starred documents; two result sets for one
    // query reads as a bug
    expect(screen.queryByText('Starred')).toBeNull();
    expect(rowTitles()).toEqual(['Holiday']);
  });

  it('renames only the copy that was double-clicked', () => {
    const starred = doc('d1', 'Budget', true);
    renderSidebar({ docs: [starred], starred: [starred] });

    const rows = document.querySelectorAll('.sidebar-item');
    fireEvent.doubleClick(rows[0]!);

    // One input, in the group that was clicked — not both copies at once
    expect(document.querySelectorAll('.sidebar-rename-input')).toHaveLength(1);
    expect(within(rows[0] as HTMLElement).getByRole('textbox')).toBeTruthy();
  });

  it('does not commit a rename on the Enter that ends IME composition', () => {
    const budget = doc('d1', 'Budget');
    const props = renderSidebar({ docs: [budget] });

    fireEvent.doubleClick(document.querySelector('.sidebar-item')!);
    const input = document.querySelector('.sidebar-rename-input') as HTMLInputElement;
    fireEvent.change(input, { target: { value: '予算' } });

    fireEvent.keyDown(input, { key: 'Enter', isComposing: true });
    expect(props.onRename).not.toHaveBeenCalled();
    expect(document.querySelector('.sidebar-rename-input')).toBeTruthy();

    fireEvent.keyDown(input, { key: 'Enter' });
    expect(props.onRename).toHaveBeenCalledWith('d1', '予算');
  });

  it('offers more starred documents when there are more to load', () => {
    const starred = doc('d1', 'Budget', true);
    const props = renderSidebar({
      docs: [starred], starred: [starred], starredHasMore: true,
    });

    fireEvent.click(screen.getByRole('button', { name: 'Show more starred' }));
    expect(props.onLoadMoreStarred).toHaveBeenCalled();
  });

  it('shows no starred heading when nothing is starred', () => {
    renderSidebar();
    expect(screen.queryByText('Starred')).toBeNull();
    expect(rowTitles()).toEqual(['Budget', 'Holiday']);
  });
});

describe('Sidebar keyboard access', () => {
  it('lists each document as a button that opens it', () => {
    const props = renderSidebar();
    const holiday = screen.getByRole('button', { name: 'Holiday' });
    fireEvent.click(holiday);
    expect(props.onActivate).toHaveBeenCalledWith('d2');
  });

  it('marks the open document as current', () => {
    renderSidebar();
    expect(screen.getByRole('button', { name: 'Budget' }).getAttribute('aria-current')).toBe('page');
    expect(screen.getByRole('button', { name: 'Holiday' }).getAttribute('aria-current')).toBeNull();
  });

  it('starts a rename on F2 without opening the document', () => {
    const props = renderSidebar();
    fireEvent.keyDown(screen.getByRole('button', { name: 'Holiday' }), { key: 'F2' });
    expect((screen.getByRole('textbox', { name: '' }) as HTMLInputElement).value).toBe('Holiday');
    expect(props.onActivate).not.toHaveBeenCalled();
  });

  it('returns focus to the document after a keyboard rename', () => {
    const props = renderSidebar();
    fireEvent.keyDown(screen.getByRole('button', { name: 'Holiday' }), { key: 'F2' });
    const input = document.querySelector<HTMLInputElement>('.sidebar-rename-input')!;
    fireEvent.change(input, { target: { value: 'Trip' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(props.onRename).toHaveBeenCalledWith('d2', 'Trip');
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Holiday' }));
  });

  it('returns focus to the document when a rename is cancelled with Escape', () => {
    const props = renderSidebar();
    fireEvent.keyDown(screen.getByRole('button', { name: 'Budget' }), { key: 'F2' });
    fireEvent.keyDown(document.querySelector('.sidebar-rename-input')!, { key: 'Escape' });
    expect(props.onRename).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Budget' }));
  });

  it('names the delete button after its document', () => {
    const props = renderSidebar();
    fireEvent.click(screen.getByRole('button', { name: 'Delete Holiday' }));
    expect(props.onDelete).toHaveBeenCalledWith('d2');
  });
});
