import { describe, it, expect } from 'vitest';
import {
  createEditor,
  $createLineBreakNode,
  $createParagraphNode,
  $createTextNode,
  $getRoot,
  type LexicalNode,
} from 'lexical';
import { $createListItemNode, $createListNode } from '@lexical/list';
import {
  $createTableCellNode,
  $createTableNode,
  $createTableRowNode,
  TableCellHeaderStates,
  type TableCellNode,
} from '@lexical/table';
import { EDITOR_NODES, EDITOR_THEME } from '../constants/editor';
import { $createImageNode } from '../nodes/ImageNode';
import { $createTemplateVariableNode } from '../nodes/TemplateVariableNode';
import { $exportMarkdown } from './markdownExport';

function exportBlocks(build: () => LexicalNode[]): string {
  const editor = createEditor({
    namespace: 'HawkDoc',
    nodes: EDITOR_NODES,
    theme: EDITOR_THEME,
    onError: (error: Error) => { throw error; },
  });
  editor.update(() => { $getRoot().append(...build()); }, { discrete: true });
  return editor.getEditorState().read(() => $exportMarkdown());
}

function paragraph(...content: (string | LexicalNode)[]) {
  return $createParagraphNode().append(
    ...content.map((item) => (typeof item === 'string' ? $createTextNode(item) : item)),
  );
}

function cell(...blocks: LexicalNode[]): TableCellNode {
  return $createTableCellNode(TableCellHeaderStates.NO_STATUS).append(...blocks);
}

function textCell(text: string): TableCellNode {
  return cell(text ? paragraph(text) : paragraph());
}

function table(...rows: TableCellNode[][]) {
  return $createTableNode().append(...rows.map((cells) => $createTableRowNode().append(...cells)));
}

describe('$exportMarkdown tables', () => {
  it('writes a table as a Markdown table, apart from the blocks around it', () => {
    const md = exportBlocks(() => [
      paragraph('Before'),
      table([textCell('Item'), textCell('Price')], [textCell('Pen'), textCell('')]),
      paragraph('After'),
    ]);
    expect(md).toBe('Before\n\n| Item | Price |\n| --- | --- |\n| Pen |  |\n\nAfter');
  });

  it('keeps formatting and template variables, and escapes pipes', () => {
    const md = exportBlocks(() => [
      table([
        cell(paragraph($createTextNode('Total').toggleFormat('bold'))),
        cell(paragraph('Dear ', $createTemplateVariableNode('name'))),
        textCell('a|b'),
      ]),
    ]);
    expect(md).toBe('| **Total** | Dear {{name}} | a\\|b |\n| --- | --- | --- |');
  });

  it('keeps every line of a cell on the same table row', () => {
    const md = exportBlocks(() => [
      table([
        cell(paragraph('one', $createLineBreakNode(), 'two'), paragraph('three')),
        cell($createListNode('bullet').append(
          $createListItemNode().append($createTextNode('x')),
          $createListItemNode().append($createListNode('bullet').append(
            $createListItemNode().append($createTextNode('y')),
          )),
        )),
        cell(paragraph('pic'), $createImageNode('https://x.test/a.png', 'a')),
      ]),
    ]);
    expect(md.split('\n')[0]).toBe('| one<br>two<br>three | x<br>y | pic<br>![a](https://x.test/a.png) |');
  });

  it('keeps columns aligned around merged cells and short rows', () => {
    const md = exportBlocks(() => [
      table(
        [textCell('A').setColSpan(2), textCell('B')],
        [textCell('C').setRowSpan(2), textCell('D'), textCell('E')],
        [textCell('F')],
      ),
    ]);
    expect(md.split('\n')).toEqual([
      '| A |  | B |',
      '| --- | --- | --- |',
      '| C | D | E |',
      '|  | F |  |',
    ]);
  });
});
