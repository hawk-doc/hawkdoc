import { HeadingNode, QuoteNode } from '@lexical/rich-text';
import { ListNode, ListItemNode } from '@lexical/list';
import { CodeNode, CodeHighlightNode } from '@lexical/code';
import { LinkNode, AutoLinkNode } from '@lexical/link';
import { HorizontalRuleNode } from '@lexical/react/LexicalHorizontalRuleNode';
import { TableNode, TableRowNode, TableCellNode } from '@lexical/table';
import { TemplateVariableNode } from '../nodes/TemplateVariableNode';
import { ImageNode } from '../nodes/ImageNode';
import { PageBreakNode } from '../nodes/PageBreakNode';
import type { BlockType } from '../interfaces';

export const TEMPLATE_VAR_REGEX = /\{\{([a-zA-Z_][a-zA-Z0-9_]*)\}\}/;

export const EDITOR_THEME = {
  root: 'editor-content',
  text: {
    bold: 'font-bold',
    italic: 'italic',
    underline: 'underline',
    strikethrough: 'line-through',
    code: 'editor-inline-code',
  },
  heading: { h1: 'editor-h1', h2: 'editor-h2', h3: 'editor-h3' },
  list: { ul: 'editor-ul', ol: 'editor-ol', listitem: 'editor-li', nested: { listitem: 'editor-li-nested' } },
  quote: 'editor-quote',
  code: 'editor-code',
  link: 'editor-link',
  table: 'editor-table',
  tableRow: 'editor-table-row',
  tableCell: 'editor-table-cell',
  tableCellHeader: 'editor-table-cell-header',
  tableSelected: 'editor-table-selection',
};

export const EDITOR_NODES = [
  HeadingNode, QuoteNode,
  ListNode, ListItemNode,
  CodeNode, CodeHighlightNode,
  LinkNode, AutoLinkNode,
  HorizontalRuleNode,
  TableNode, TableRowNode, TableCellNode,
  TemplateVariableNode,
  ImageNode,
  PageBreakNode,
];

export const BLOCK_TYPES: { type: BlockType; label: string }[] = [
  { type: 'paragraph', label: 'Paragraph' },
  { type: 'h1',        label: 'Heading 1' },
  { type: 'h2',        label: 'Heading 2' },
  { type: 'h3',        label: 'Heading 3' },
  { type: 'bullet',    label: 'Bullet list' },
  { type: 'number',    label: 'Numbered list' },
  { type: 'quote',     label: 'Quote' },
  { type: 'code',      label: 'Code block' },
];

export const FONT_FAMILIES: { label: string; css: string }[] = [
  { label: 'Inter',           css: 'Inter' },
  { label: 'Georgia',         css: 'Georgia' },
  { label: 'Times New Roman', css: '"Times New Roman"' },
  { label: 'Arial',           css: 'Arial' },
  { label: 'Courier New',     css: '"Courier New"' },
];

export const FONT_SIZES = [
  '8', '9', '10', '11', '12', '14', '16', '18', '20', '24', '28', '32', '36', '48', '72',
];

// Matches the API's Zod schema for document titles
export const MAX_TITLE_LENGTH = 500;
