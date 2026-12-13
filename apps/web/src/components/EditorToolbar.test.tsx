import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, act, screen, fireEvent, waitFor } from '@testing-library/react';
import { Profiler, type ReactNode } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  createEditor,
  $getRoot,
  $getSelection,
  $isRangeSelection,
  $createParagraphNode,
  $createTextNode,
  $isTextNode,
  FORMAT_TEXT_COMMAND,
  UNDO_COMMAND,
  type LexicalEditor,
} from 'lexical';
import { $createHeadingNode } from '@lexical/rich-text';
import { EditorToolbar } from './EditorToolbar';
import { AuthProvider } from '../context/AuthContext';
import { EDITOR_NODES } from '../constants/editor';

function makeEditor(): LexicalEditor {
  return createEditor({ nodes: EDITOR_NODES, onError: (error: Error) => { throw error; } });
}

/** Counts commits of the toolbar's subtree */
function mountToolbar(editor: LexicalEditor) {
  const counter = { commits: 0 };
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const tree = (children: ReactNode) => (
    <QueryClientProvider client={client}>
      <AuthProvider>
        <Profiler id="toolbar" onRender={() => { counter.commits += 1; }}>
          {children}
        </Profiler>
      </AuthProvider>
    </QueryClientProvider>
  );

  render(tree(
    <EditorToolbar
      editor={editor}
      onExportPDF={vi.fn()}
      onExportDOCX={vi.fn()}
      onImportDOCX={vi.fn()}
      onOpenHistory={vi.fn()}
      isSaving={false}
      title="Notes"
      onToggleFocusMode={vi.fn()}
    />,
  ));

  return counter;
}

/** The document's single text node */
function textNode() {
  const node = $getRoot().getLastDescendant();
  if (!$isTextNode(node)) throw new Error('expected a text node');
  return node;
}

/** A paragraph with the caret at the end of it, as if just typed into */
function seed(editor: LexicalEditor): void {
  act(() => {
    editor.update(() => {
      const root = $getRoot();
      root.clear();
      root.append($createParagraphNode().append($createTextNode('hawk')));
      root.selectEnd();
    }, { discrete: true });
  });
}

/**
 * Types one character. An editor with no root element has no DOM selection to
 * restore, so each update places the caret before inserting, the way a real
 * keystroke arrives with one.
 */
function type(editor: LexicalEditor, char: string): void {
  act(() => {
    editor.update(() => {
      const node = textNode();
      const end = node.getTextContentSize();
      node.select(end, end);
      const selection = $getSelection();
      if ($isRangeSelection(selection)) selection.insertText(char);
    }, { discrete: true });
  });
}

const textOf = (editor: LexicalEditor) =>
  editor.getEditorState().read(() => $getRoot().getTextContent());

beforeEach(() => { localStorage.clear(); });

describe('EditorToolbar', () => {
  it('does not re-render while typing inside one paragraph', () => {
    const editor = makeEditor();
    const counter = mountToolbar(editor);
    seed(editor);

    counter.commits = 0;
    for (const char of ['d', 'o', 'c']) type(editor, char);

    // The characters really landed — otherwise this test would pass by
    // measuring an editor that was never typed into.
    expect(textOf(editor)).toBe('hawkdoc');
    // Nothing the toolbar shows changed: same block type, same formatting,
    // same font. Re-rendering 846 lines of toolbar per keystroke is what this
    // guards against.
    expect(counter.commits).toBe(0);
  });

  it('still re-renders when the block type changes', () => {
    const editor = makeEditor();
    const counter = mountToolbar(editor);
    seed(editor);

    counter.commits = 0;
    act(() => {
      editor.update(() => {
        const paragraph = $getRoot().getFirstChild();
        const heading = $createHeadingNode('h1');
        heading.append($createTextNode('hawk'));
        paragraph?.replace(heading);
        heading.selectEnd();
      }, { discrete: true });
    });

    expect(counter.commits).toBeGreaterThan(0);
  });

  it('still re-renders when the selection picks up a format', () => {
    const editor = makeEditor();
    const counter = mountToolbar(editor);
    seed(editor);

    counter.commits = 0;
    act(() => {
      editor.update(() => {
        const node = textNode();
        node.select(0, node.getTextContentSize());
        const selection = $getSelection();
        if ($isRangeSelection(selection)) selection.formatText('bold');
      }, { discrete: true });
    });

    expect(counter.commits).toBeGreaterThan(0);
  });

  describe('Copy as Markdown', () => {
    function openAndCopy() {
      mountToolbar(makeEditor());
      fireEvent.click(screen.getByTitle('Export'));
      fireEvent.click(screen.getByText('Copy as Markdown'));
    }

    it('shows an error when the clipboard write is rejected', async () => {
      vi.spyOn(console, 'error').mockImplementation(() => {});
      Object.assign(navigator, { clipboard: { writeText: vi.fn().mockRejectedValue(new Error('denied')) } });
      openAndCopy();
      expect((await screen.findByRole('alert')).textContent).toContain('Could not copy Markdown');
    });

    it('shows an error when the clipboard API is unavailable', async () => {
      vi.spyOn(console, 'error').mockImplementation(() => {});
      Object.assign(navigator, { clipboard: undefined });
      openAndCopy();
      await waitFor(() => { expect(screen.getByRole('alert')).toBeTruthy(); });
    });
  });
});

describe('EditorToolbar shortcut hints', () => {
  const realPlatform = navigator.platform;
  const setPlatform = (platform: string) => {
    Object.defineProperty(navigator, 'platform', { value: platform, configurable: true });
  };
  afterEach(() => { setPlatform(realPlatform); });

  it('promises the command key on a Mac', () => {
    setPlatform('MacIntel');
    mountToolbar(makeEditor());
    expect(screen.getByTitle('Bold (⌘B)')).toBeTruthy();
    expect(screen.getByTitle('Redo (⌘⇧Z)')).toBeTruthy();
  });

  it('promises control everywhere else', () => {
    setPlatform('Win32');
    mountToolbar(makeEditor());
    // The toolbar used to say ⌘B to every user, which was a key most of them
    // do not have
    expect(screen.getByTitle('Bold (Ctrl+B)')).toBeTruthy();
    expect(screen.getByTitle('Redo (Ctrl+Shift+Z)')).toBeTruthy();
    expect(screen.queryByTitle('Bold (⌘B)')).toBeNull();
  });
});

describe('EditorToolbar accessibility', () => {
  it('is a named toolbar whose icon buttons have accessible names', () => {
    mountToolbar(makeEditor());
    const toolbar = screen.getByRole('toolbar', { name: 'Editor toolbar' });
    for (const name of ['Undo', 'Redo', 'Bold', 'Italic', 'Underline', 'Strikethrough', 'Inline code', 'Link', 'Align left', 'Justify', 'Upload image', 'Focus mode']) {
      expect(toolbar.contains(screen.getByRole('button', { name }))).toBe(true);
    }
    // The tooltip still carries the shortcut hint, the name stays plain
    expect(screen.getByRole('button', { name: 'Bold' }).getAttribute('title')).toMatch(/^Bold \(/);
  });

  it('announces pressed state on format toggles only', () => {
    const editor = makeEditor();
    mountToolbar(editor);
    seed(editor);

    const bold = () => screen.getByRole('button', { name: 'Bold' });
    expect(bold().getAttribute('aria-pressed')).toBe('false');
    // Plain actions are not toggles
    expect(screen.getByRole('button', { name: 'Align left' }).hasAttribute('aria-pressed')).toBe(false);

    act(() => {
      editor.update(() => {
        const node = textNode();
        node.select(0, node.getTextContentSize());
        const selection = $getSelection();
        if ($isRangeSelection(selection)) selection.formatText('bold');
      }, { discrete: true });
    });

    expect(bold().getAttribute('aria-pressed')).toBe('true');
  });
});

describe('EditorToolbar button activation', () => {
  it('runs the action when the keyboard activates a button', () => {
    const editor = makeEditor();
    mountToolbar(editor);
    const dispatch = vi.spyOn(editor, 'dispatchCommand');

    // Enter/Space on a focused button fires a click with detail 0 and no mousedown
    fireEvent.click(screen.getByRole('button', { name: 'Bold' }), { detail: 0 });

    expect(dispatch).toHaveBeenCalledTimes(1);
    expect(dispatch).toHaveBeenCalledWith(FORMAT_TEXT_COMMAND, 'bold');
  });

  it('runs the action once for a pointer press', () => {
    const editor = makeEditor();
    mountToolbar(editor);
    const dispatch = vi.spyOn(editor, 'dispatchCommand');
    const bold = screen.getByRole('button', { name: 'Bold' });

    fireEvent.mouseDown(bold);
    fireEvent.click(bold, { detail: 1 });

    expect(dispatch).toHaveBeenCalledTimes(1);
    expect(dispatch).toHaveBeenCalledWith(FORMAT_TEXT_COMMAND, 'bold');
  });

  it('keeps the editor selection on pointer press', () => {
    mountToolbar(makeEditor());
    const event = new MouseEvent('mousedown', { bubbles: true, cancelable: true });
    screen.getByRole('button', { name: 'Italic' }).dispatchEvent(event);
    expect(event.defaultPrevented).toBe(true);
  });

  it('ignores keyboard activation of a disabled button', () => {
    const editor = makeEditor();
    mountToolbar(editor);
    const dispatch = vi.spyOn(editor, 'dispatchCommand');

    // Nothing to undo yet, so Undo is disabled
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }), { detail: 0 });

    expect(dispatch).not.toHaveBeenCalledWith(UNDO_COMMAND, undefined);
  });
});
