import { act, fireEvent, render, screen } from '@testing-library/react';
import { CodeNode } from '@lexical/code';
import {
  $createListItemNode,
  $createListNode,
  INSERT_UNORDERED_LIST_COMMAND,
  insertList,
  ListItemNode,
  ListNode,
} from '@lexical/list';
import { HeadingNode, QuoteNode } from '@lexical/rich-text';
import { INSERT_TABLE_COMMAND } from '@lexical/table';
import {
  $createParagraphNode,
  $createTextNode,
  $getRoot,
  $getSelection,
  $isRangeSelection,
  COMMAND_PRIORITY_EDITOR,
  createEditor,
  KEY_ENTER_COMMAND,
  type LexicalEditor,
} from 'lexical';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { TemplateVariableNode } from '../nodes/TemplateVariableNode';
import { SlashCommandMenu } from './SlashCommandMenu';

const anchorRect = { top: 0, left: 0, bottom: 20, right: 0, width: 0, height: 20 } as DOMRect;

beforeEach(() => {
  // jsdom does not implement scrollIntoView.
  Element.prototype.scrollIntoView = vi.fn();
});

/** An editor holding `before|after` in one paragraph, with the menu open at the caret. */
function setup(before: string, query: string, after = '') {
  const editor = createEditor({
    nodes: [HeadingNode, QuoteNode, CodeNode, ListNode, ListItemNode, TemplateVariableNode],
    onError: (e) => { throw e; },
  });
  // Without a root element the selection is lost between updates.
  const root = document.createElement('div');
  root.contentEditable = 'true';
  document.body.replaceChildren(root);
  editor.setRootElement(root);
  editor.update(() => {
    const text = $createTextNode(before + after);
    $getRoot().append($createParagraphNode().append(text));
    text.select(before.length, before.length);
  }, { discrete: true });
  const onClose = vi.fn();
  render(
    <SlashCommandMenu editor={editor} query={query} anchorRect={anchorRect} onClose={onClose} />,
  );
  return { editor, onClose };
}

async function pressEnter(editor: LexicalEditor) {
  const event = new KeyboardEvent('keydown', { key: 'Enter', cancelable: true });
  await act(async () => { editor.dispatchCommand(KEY_ENTER_COMMAND, event); });
  return event;
}

const blocks = (editor: LexicalEditor) =>
  editor.getEditorState().read(() =>
    $getRoot().getChildren().map((n) => [n.getType(), n.getTextContent()]));

const caretOffset = (editor: LexicalEditor) =>
  editor.getEditorState().read(() => {
    const selection = $getSelection();
    return $isRangeSelection(selection) ? selection.anchor.offset : null;
  });

describe('SlashCommandMenu running a command', () => {
  it('keeps the browser from also inserting a new line on Enter', async () => {
    const { editor, onClose } = setup('/h1', 'h1');
    const event = await pressEnter(editor);
    expect(event.defaultPrevented).toBe(true);
    expect(onClose).toHaveBeenCalled();
    expect(blocks(editor)).toEqual([['heading', '']]);
  });

  it.each([
    ['h2', 'heading'],
    ['quote', 'quote'],
    ['code', 'code'],
    ['paragraph', 'paragraph'],
  ])('converts the block with /%s and keeps the text around the command', async (query, type) => {
    const { editor } = setup(`hello /${query}`, query, ' world');
    await pressEnter(editor);
    expect(blocks(editor)).toEqual([[type, 'hello  world']]);
    expect(caretOffset(editor)).toBe('hello '.length);
  });

  it('removes only the typed command when later text has a slash too', async () => {
    const { editor } = setup('/h1', 'h1', ' and/or');
    await pressEnter(editor);
    expect(blocks(editor)).toEqual([['heading', ' and/or']]);
  });

  it('removes the typed command before a table is inserted', async () => {
    const { editor } = setup('/table', 'table');
    const textAtInsert = vi.fn();
    editor.registerCommand(INSERT_TABLE_COMMAND, () => {
      textAtInsert($getRoot().getTextContent());
      return true;
    }, COMMAND_PRIORITY_EDITOR);
    await pressEnter(editor);
    expect(textAtInsert.mock.calls).toEqual([['']]);
  });

  it('turns the line into a list', async () => {
    const { editor } = setup('/bullet', 'bullet', 'milk');
    editor.registerCommand(INSERT_UNORDERED_LIST_COMMAND, () => {
      insertList(editor, 'bullet');
      return true;
    }, COMMAND_PRIORITY_EDITOR);
    await pressEnter(editor);
    expect(blocks(editor)).toEqual([['list', 'milk']]);
  });

  it('leaves the other items alone when converting a list item', async () => {
    const { editor } = setup('', 'h1');
    editor.update(() => {
      const text = $createTextNode('two/h1');
      const item = (child: ReturnType<typeof $createTextNode>) => $createListItemNode().append(child);
      $getRoot().clear().append(
        $createListNode('bullet').append(
          item($createTextNode('one')), item(text), item($createTextNode('three')),
        ),
      );
      text.select();
    }, { discrete: true });
    await pressEnter(editor);
    expect(blocks(editor)).toEqual([['list', 'one'], ['heading', 'two'], ['list', 'three']]);
  });

  it('keeps the typed command until the variable dialog is confirmed', async () => {
    const { editor, onClose } = setup('Dear /template', 'template', ', hi');
    await pressEnter(editor);
    // Changing the text here would make the editor unmount the menu and its dialog.
    expect(blocks(editor)).toEqual([['paragraph', 'Dear /template, hi']]);
    expect(onClose).not.toHaveBeenCalled();

    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'name' } });
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Insert' })); });
    expect(blocks(editor)).toEqual([['paragraph', 'Dear {{name}}, hi']]);
    expect(onClose).toHaveBeenCalled();
  });

  it('removes the typed command when the variable dialog is cancelled', async () => {
    const { editor, onClose } = setup('Dear /template', 'template', ', hi');
    await pressEnter(editor);
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Cancel' })); });
    expect(blocks(editor)).toEqual([['paragraph', 'Dear , hi']]);
    expect(onClose).toHaveBeenCalled();
  });
});
