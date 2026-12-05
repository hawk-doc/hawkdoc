import { act, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

type UpdateListener = (payload: { editorState: { read: (fn: () => void) => void } }) => void;

const listeners: UpdateListener[] = [];
const cellElement = document.createElement('td');
cellElement.getBoundingClientRect = () => ({
  top: 200, right: 300, bottom: 230, left: 200, width: 100, height: 30, x: 200, y: 200, toJSON: () => ({}),
});

const fakeEditor = {
  registerUpdateListener: (listener: UpdateListener) => {
    listeners.push(listener);
    return () => {
      listeners.splice(listeners.indexOf(listener), 1);
    };
  },
  getElementByKey: () => cellElement,
  update: vi.fn(),
};

let inCell = true;

vi.mock('@lexical/react/LexicalComposerContext', () => ({
  useLexicalComposerContext: () => [fakeEditor],
}));

vi.mock('@lexical/react/LexicalTablePlugin', () => ({
  TablePlugin: () => null,
}));

vi.mock('@lexical/table', () => ({
  $findCellNode: () => (inCell ? { getKey: () => 'cell-1' } : null),
  $findTableNode: () => null,
  $insertTableColumn__EXPERIMENTAL: vi.fn(),
  $insertTableRow__EXPERIMENTAL: vi.fn(),
  $deleteTableColumn__EXPERIMENTAL: vi.fn(),
  $deleteTableRow__EXPERIMENTAL: vi.fn(),
  $isTableRowNode: () => false,
}));

vi.mock('lexical', () => ({
  $getSelection: () => ({ anchor: { getNode: () => ({}) } }),
  $isRangeSelection: () => true,
}));

import { TablePlugin } from './TablePlugin';

function emitUpdate() {
  act(() => {
    listeners.forEach((listener) => listener({ editorState: { read: (fn) => fn() } }));
  });
}

describe('TablePlugin action menu', () => {
  afterEach(() => {
    inCell = true;
  });

  it('stays hidden while the selection is outside a table cell', () => {
    inCell = false;
    render(<TablePlugin />);
    emitUpdate();
    expect(screen.queryByRole('toolbar')).toBeNull();
  });

  it('renders as a labelled toolbar with an accessible name per action', () => {
    render(<TablePlugin />);
    emitUpdate();

    const toolbar = screen.getByRole('toolbar', { name: 'Table actions' });
    const names = Array.from(toolbar.querySelectorAll('button')).map((b) => b.getAttribute('aria-label'));
    expect(names).toEqual(['Add row below', 'Add column right', 'Delete row', 'Delete column']);
    expect(screen.getByRole('button', { name: 'Delete column' })).toBeTruthy();
  });

  it('supports dark mode on the menu surface', () => {
    render(<TablePlugin />);
    emitUpdate();

    const toolbar = screen.getByRole('toolbar', { name: 'Table actions' });
    expect(toolbar.className).toContain('dark:bg-[#2d2f31]');
    expect(toolbar.className).toContain('dark:border-[#3c4043]');
  });

  it('runs the action on mousedown without moving focus out of the editor', () => {
    fakeEditor.update.mockClear();
    render(<TablePlugin />);
    emitUpdate();

    const button = screen.getByRole('button', { name: 'Add row below' });
    const event = new MouseEvent('mousedown', { bubbles: true, cancelable: true });
    act(() => {
      button.dispatchEvent(event);
    });
    expect(event.defaultPrevented).toBe(true);
    expect(fakeEditor.update).toHaveBeenCalledTimes(1);
  });
});
