import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

type UpdateListener = (payload: { editorState: { read: (fn: () => void) => void } }) => void;

const listeners: UpdateListener[] = [];
const cellElement = document.createElement('td');
cellElement.getBoundingClientRect = () => ({
  top: 200, right: 300, bottom: 230, left: 200, width: 100, height: 30, x: 200, y: 200, toJSON: () => ({}),
});

let keyDown: (event: KeyboardEvent) => boolean = () => false;

const fakeEditor = {
  registerUpdateListener: (listener: UpdateListener) => {
    listeners.push(listener);
    return () => {
      listeners.splice(listeners.indexOf(listener), 1);
    };
  },
  getElementByKey: () => cellElement,
  update: vi.fn(),
  focus: vi.fn(),
  registerCommand: (_command: unknown, handler: (event: KeyboardEvent) => boolean) => {
    keyDown = handler;
    return () => {
      keyDown = () => false;
    };
  },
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
  COMMAND_PRIORITY_HIGH: 3,
  KEY_DOWN_COMMAND: 'KEY_DOWN_COMMAND',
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

  describe('from the keyboard', () => {
    const altF10 = () => new KeyboardEvent('keydown', { key: 'F10', altKey: true, cancelable: true });
    const button = (name: string) => screen.getByRole('button', { name });

    function openMenu() {
      fakeEditor.update.mockClear();
      fakeEditor.focus.mockClear();
      render(<TablePlugin />);
      emitUpdate();
    }

    it('moves focus to the first action with Alt+F10', () => {
      openMenu();
      const event = altF10();
      expect(keyDown(event)).toBe(true);
      expect(event.defaultPrevented).toBe(true);
      expect(document.activeElement).toBe(button('Add row below'));
    });

    it('leaves Alt+F10 alone outside a table, and other keys alone inside one', () => {
      inCell = false;
      openMenu();
      expect(keyDown(altF10())).toBe(false);

      inCell = true;
      emitUpdate();
      expect(keyDown(new KeyboardEvent('keydown', { key: 'F10' }))).toBe(false);
    });

    it('moves between actions with the arrow keys, Home and End, wrapping around', () => {
      openMenu();
      button('Add row below').focus();
      const press = (key: string) => fireEvent.keyDown(document.activeElement as Element, { key });

      press('ArrowRight');
      expect(document.activeElement).toBe(button('Add column right'));
      press('End');
      expect(document.activeElement).toBe(button('Delete column'));
      press('ArrowRight');
      expect(document.activeElement).toBe(button('Add row below'));
      press('ArrowLeft');
      expect(document.activeElement).toBe(button('Delete column'));
      press('Home');
      expect(document.activeElement).toBe(button('Add row below'));
    });

    it('runs the action once on Enter or Space and returns to the editor', () => {
      openMenu();
      fireEvent.click(button('Add row below'), { detail: 0 });
      expect(fakeEditor.update).toHaveBeenCalledTimes(1);
      expect(fakeEditor.focus).toHaveBeenCalledTimes(1);
    });

    it('does not run the action twice for a mouse click', () => {
      openMenu();
      fireEvent.mouseDown(button('Add row below'));
      fireEvent.click(button('Add row below'), { detail: 1 });
      expect(fakeEditor.update).toHaveBeenCalledTimes(1);
      expect(fakeEditor.focus).not.toHaveBeenCalled();
    });

    it('returns to the editor on Escape without passing it on', () => {
      openMenu();
      const onDocumentKeyDown = vi.fn();
      document.addEventListener('keydown', onDocumentKeyDown);
      fireEvent.keyDown(button('Delete row'), { key: 'Escape' });
      document.removeEventListener('keydown', onDocumentKeyDown);

      expect(fakeEditor.focus).toHaveBeenCalledTimes(1);
      expect(fakeEditor.update).not.toHaveBeenCalled();
      expect(onDocumentKeyDown).not.toHaveBeenCalled();
    });
  });
});
