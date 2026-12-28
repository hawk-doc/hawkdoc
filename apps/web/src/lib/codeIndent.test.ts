import { describe, it, expect } from 'vitest';
import {
  $createLineBreakNode,
  $createParagraphNode,
  $createTabNode,
  $createTextNode,
  $getRoot,
  $getSelection,
  $isRangeSelection,
  $setSelection,
  createEditor,
  KEY_TAB_COMMAND,
  type ElementNode,
  type LexicalEditor,
  type LexicalNode,
} from 'lexical';
import { $createCodeNode } from '@lexical/code';
import { EDITOR_NODES } from '../constants/editor';
import { registerCodeIndentation } from './codeIndent';

/** Caret or selection as [line, column] */
type Position = [number, number];

function $appendLines(block: ElementNode, text: string) {
  text.split('\n').forEach((line, i) => {
    if (i > 0) block.append($createLineBreakNode());
    line.split(/(\t)/).filter(Boolean).forEach((part) =>
      block.append(part === '\t' ? $createTabNode() : $createTextNode(part)),
    );
  });
}

function codeEditor(text: string): LexicalEditor {
  const editor = createEditor({
    nodes: EDITOR_NODES,
    onError: (error: Error) => { throw error; },
  });
  registerCodeIndentation(editor);
  editor.update(() => {
    const code = $createCodeNode();
    $getRoot().append(code);
    $appendLines(code, text);
  }, { discrete: true });
  return editor;
}

/** The selection point for a [line, column] of the code block */
function $pointAt([line, column]: Position): [string, number, 'text' | 'element'] {
  const code = $getRoot().getFirstChildOrThrow<ElementNode>();
  const children: LexicalNode[] = code.getChildren();
  let index = 0;
  for (let l = 0; l < line; index++) if (children[index]!.getType() === 'linebreak') l++;
  let left = column;
  for (let i = index; i < children.length && children[i]!.getType() !== 'linebreak'; i++) {
    const size = children[i]!.getTextContentSize();
    if (left <= size) return [children[i]!.getKey(), left, 'text'];
    left -= size;
  }
  return [code.getKey(), index, 'element'];
}

function pressTab(editor: LexicalEditor, from: Position, to: Position = from, init: KeyboardEventInit = {}) {
  const event = new KeyboardEvent('keydown', { key: 'Tab', cancelable: true, ...init });
  let handled = false;
  editor.update(() => {
    const selection = $getRoot().getFirstChildOrThrow<ElementNode>().select();
    selection.anchor.set(...$pointAt(from));
    selection.focus.set(...$pointAt(to));
    handled = editor.dispatchCommand(KEY_TAB_COMMAND, event);
  }, { discrete: true });
  expect(event.defaultPrevented).toBe(handled);
  return handled;
}

const shift = { shiftKey: true };

function textOf(editor: LexicalEditor): string {
  return editor.getEditorState().read(() => $getRoot().getFirstChildOrThrow().getTextContent());
}

/** The code with `|` at the caret, or around the selection */
function marked(editor: LexicalEditor): string {
  return editor.getEditorState().read(() => {
    const selection = $getSelection();
    if (!$isRangeSelection(selection)) throw new Error('Expected a selection');
    const code = $getRoot().getFirstChildOrThrow<ElementNode>();
    const offsets = [selection.anchor, selection.focus].map((point) => {
      const node = point.getNode();
      const index = point.type === 'element' ? point.offset : node.getIndexWithinParent();
      const before = code.getChildren().slice(0, index);
      const length = before.reduce((sum, child) => sum + child.getTextContentSize(), 0);
      return point.type === 'element' ? length : length + point.offset;
    });
    const text = code.getTextContent();
    const start = Math.min(...offsets);
    const end = Math.max(...offsets);
    const middle = start === end ? '' : `${text.slice(start, end)}|`;
    return `${text.slice(0, start)}|${middle}${text.slice(end)}`;
  });
}

describe('Tab in a code block', () => {
  it('indents at the caret and moves the caret along', () => {
    const editor = codeEditor('ab\ncd');
    expect(pressTab(editor, [1, 1])).toBe(true);
    expect(textOf(editor)).toBe('ab\nc  d');
    expect(marked(editor)).toBe('ab\nc  |d');
  });

  it('indents an empty code block', () => {
    const editor = codeEditor('');
    expect(pressTab(editor, [0, 0])).toBe(true);
    expect(marked(editor)).toBe('  |');
  });

  it('indents on an empty line between others', () => {
    const editor = codeEditor('a\n\nb');
    expect(pressTab(editor, [1, 0])).toBe(true);
    expect(marked(editor)).toBe('a\n  |\nb');
  });

  it('indents every selected line, skipping empty ones, without replacing text', () => {
    const editor = codeEditor('a\nb\n\nc\nd');
    expect(pressTab(editor, [1, 0], [3, 1])).toBe(true);
    expect(textOf(editor)).toBe('a\n  b\n\n  c\nd');
  });

  it('treats a backward selection the same way', () => {
    const editor = codeEditor('a\nb\nc');
    pressTab(editor, [1, 1], [0, 0]);
    expect(textOf(editor)).toBe('  a\n  b\nc');
  });

  it('leaves out a line the selection only reaches the start of', () => {
    const editor = codeEditor('a\nb\nc');
    pressTab(editor, [0, 0], [2, 0]);
    expect(textOf(editor)).toBe('  a\n  b\nc');
  });

  it('keeps the lines selected, so Tab can be pressed again and undone with Shift+Tab', () => {
    const editor = codeEditor('ab\ncd');
    const press = (init: KeyboardEventInit = {}) =>
      editor.update(() => {
        // Without a DOM selection to read, carry the last one over by hand.
        const last = editor.getEditorState().read(() => $getSelection()?.clone() ?? null);
        $setSelection(last);
        editor.dispatchCommand(KEY_TAB_COMMAND, new KeyboardEvent('keydown', { key: 'Tab', ...init }));
      }, { discrete: true });
    pressTab(editor, [0, 1], [1, 1]);
    press();
    expect(textOf(editor)).toBe('    ab\n    cd');
    press(shift);
    press(shift);
    expect(textOf(editor)).toBe('ab\ncd');
    expect(marked(editor)).toBe('a|b\nc|d');
  });
});

describe('Shift+Tab in a code block', () => {
  it('outdents the line from anywhere in it and keeps the caret on its character', () => {
    const editor = codeEditor('a\n    bc');
    expect(pressTab(editor, [1, 5], [1, 5], shift)).toBe(true);
    expect(marked(editor)).toBe('a\n  b|c');
  });

  it('removes a tab character or a single leading space', () => {
    const editor = codeEditor('\ta\n b\nc');
    expect(pressTab(editor, [0, 1], [2, 1], shift)).toBe(true);
    expect(textOf(editor)).toBe('a\nb\nc');
  });

  it('clears a line that only holds indentation', () => {
    const editor = codeEditor('a\n  \nb');
    pressTab(editor, [1, 2], [1, 2], shift);
    expect(marked(editor)).toBe('a\n|\nb');
  });

  it('is left to the browser when there is nothing to outdent', () => {
    const editor = codeEditor('a\nb');
    expect(pressTab(editor, [1, 1], [1, 1], shift)).toBe(false);
    expect(textOf(editor)).toBe('a\nb');
  });
});

describe('Tab elsewhere', () => {
  it('is left to the browser with a modifier', () => {
    const editor = codeEditor('a');
    expect(pressTab(editor, [0, 0], [0, 0], { ctrlKey: true })).toBe(false);
  });

  it('is left to the browser in a paragraph or a selection reaching out of the code', () => {
    const editor = codeEditor('a');
    const press = (fromCode: boolean) => {
      let handled = true;
      editor.update(() => {
        const text = $createTextNode('text');
        $getRoot().append($createParagraphNode().append(text));
        const selection = text.select(0, 2);
        if (fromCode) selection.anchor.set(...$pointAt([0, 0]));
        handled = editor.dispatchCommand(KEY_TAB_COMMAND, new KeyboardEvent('keydown', { key: 'Tab' }));
      }, { discrete: true });
      return handled;
    };
    expect(press(false)).toBe(false);
    expect(press(true)).toBe(false);
    expect(textOf(editor)).toBe('a');
  });
});
