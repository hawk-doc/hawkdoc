import { describe, it, expect, vi } from 'vitest';
import {
  $createParagraphNode,
  $createTextNode,
  $getRoot,
  createEditor,
  KEY_TAB_COMMAND,
  type LexicalEditor,
  type TextNode,
} from 'lexical';
import { $createListItemNode, $createListNode, type ListType } from '@lexical/list';
import { EDITOR_NODES, EDITOR_THEME } from '../constants/editor';
import { $exportMarkdown } from './markdownExport';
import { MAX_LIST_INDENT, registerListIndentation } from './listIndent';

/** An editor holding one list; each item is given as [text, indent]. */
function listEditor(items: [string, number][], type: ListType = 'bullet'): LexicalEditor {
  const editor = createEditor({
    namespace: 'HawkDoc',
    nodes: EDITOR_NODES,
    theme: EDITOR_THEME,
    onError: (error: Error) => { throw error; },
  });
  registerListIndentation(editor);
  editor.update(() => {
    const list = $createListNode(type);
    $getRoot().append(list);
    const nodes = items.map(([text]) => $createListItemNode().append($createTextNode(text)));
    list.append(...nodes);
    nodes.forEach((node, i) => node.setIndent(items[i]![1]));
  }, { discrete: true });
  return editor;
}

function $textNamed(text: string): TextNode {
  return $getRoot().getAllTextNodes().find((node) => node.getTextContent() === text)!;
}

/** Selects from one item to another, then presses Tab. */
function pressTab(
  editor: LexicalEditor,
  from: string,
  { to = from, ...init }: KeyboardEventInit & { to?: string } = {},
) {
  const event = new KeyboardEvent('keydown', { key: 'Tab', cancelable: true, ...init });
  let handled = false;
  editor.update(() => {
    const start = $textNamed(from);
    const end = $textNamed(to);
    const selection = start.select(0, 0);
    selection.focus.set(end.getKey(), end.getTextContentSize(), 'text');
    handled = editor.dispatchCommand(KEY_TAB_COMMAND, event);
  }, { discrete: true });
  return { handled, prevented: event.defaultPrevented };
}

function markdown(editor: LexicalEditor): string {
  return editor.getEditorState().read(() => $exportMarkdown());
}

const TAKEN = { handled: true, prevented: true };
const LEFT_TO_BROWSER = { handled: false, prevented: false };

describe('Tab in a list', () => {
  it('nests an item under the one before it, and Shift+Tab brings it back', () => {
    const editor = listEditor([['a', 0], ['b', 0], ['c', 0]]);
    expect(pressTab(editor, 'b')).toEqual(TAKEN);
    expect(markdown(editor)).toBe('- a\n    - b\n- c');
    expect(pressTab(editor, 'b', { shiftKey: true })).toEqual(TAKEN);
    expect(markdown(editor)).toBe('- a\n- b\n- c');
  });

  it('keeps the numbering style of an ordered list', () => {
    const editor = listEditor([['a', 0], ['b', 0], ['c', 0]], 'number');
    pressTab(editor, 'b');
    expect(markdown(editor)).toBe('1. a\n    1. b\n2. c');
  });

  it('moves every selected item, keeping their shape', () => {
    const editor = listEditor([['a', 0], ['b', 0], ['c', 1], ['d', 0]]);
    pressTab(editor, 'b', { to: 'd' });
    expect(markdown(editor)).toBe('- a\n    - b\n        - c\n    - d');
    pressTab(editor, 'b', { to: 'd', shiftKey: true });
    expect(markdown(editor)).toBe('- a\n- b\n    - c\n- d');
  });

  it('handles a selection made backwards', () => {
    const editor = listEditor([['a', 0], ['b', 0], ['c', 0]]);
    pressTab(editor, 'c', { to: 'b' });
    expect(markdown(editor)).toBe('- a\n    - b\n    - c');
  });

  it('does not indent an item with nothing before it, nor move focus', () => {
    const editor = listEditor([['a', 0], ['b', 1]]);
    expect(pressTab(editor, 'a')).toEqual(TAKEN);
    expect(pressTab(editor, 'b')).toEqual(TAKEN);
    expect(pressTab(editor, 'a', { to: 'b' })).toEqual(TAKEN);
    expect(markdown(editor)).toBe('- a\n    - b');
  });

  it('stops at the deepest level', () => {
    const levels = Array.from({ length: MAX_LIST_INDENT + 1 }, (_, i): [string, number] => [`l${i}`, i]);
    const editor = listEditor([...levels, ['last', MAX_LIST_INDENT]]);
    const before = markdown(editor);
    expect(pressTab(editor, 'last')).toEqual(TAKEN);
    expect(markdown(editor)).toBe(before);
  });
});

describe('Tab that is not for a list', () => {
  it('leaves Shift+Tab on a top-level item to the browser', () => {
    const editor = listEditor([['a', 0], ['b', 0]]);
    expect(pressTab(editor, 'b', { shiftKey: true })).toEqual(LEFT_TO_BROWSER);
  });

  it('leaves Tab in a paragraph to the browser', () => {
    const editor = listEditor([['a', 0]]);
    editor.update(() => {
      $getRoot().append($createParagraphNode().append($createTextNode('text')));
    }, { discrete: true });
    expect(pressTab(editor, 'text')).toEqual(LEFT_TO_BROWSER);
  });

  it.each(['ctrlKey', 'metaKey', 'altKey', 'isComposing'])('ignores Tab with %s', (flag) => {
    const editor = listEditor([['a', 0], ['b', 0]]);
    expect(pressTab(editor, 'b', { [flag]: true })).toEqual(LEFT_TO_BROWSER);
    expect(markdown(editor)).toBe('- a\n- b');
  });

  it('stops listening once unregistered', () => {
    const editor = createEditor({ nodes: EDITOR_NODES });
    const spy = vi.spyOn(editor, 'registerCommand');
    registerListIndentation(editor)();
    expect(spy).toHaveBeenCalledOnce();
    expect(editor.dispatchCommand(KEY_TAB_COMMAND, new KeyboardEvent('keydown', { key: 'Tab' }))).toBe(false);
  });
});
