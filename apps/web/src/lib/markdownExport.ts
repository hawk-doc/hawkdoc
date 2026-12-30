import { $convertToMarkdownString, TRANSFORMERS, type ElementTransformer, type Transformer } from '@lexical/markdown';
import {
  $createHorizontalRuleNode,
  $isHorizontalRuleNode,
  HorizontalRuleNode,
} from '@lexical/react/LexicalHorizontalRuleNode';
import { $isTableCellNode, $isTableNode, $isTableRowNode, TableNode } from '@lexical/table';
import { $isElementNode, type ElementNode, type LexicalNode } from 'lexical';
import { $isImageNode, ImageNode } from '../nodes/ImageNode';
import { $isPageBreakNode, PageBreakNode } from '../nodes/PageBreakNode';

// Lexical's Markdown export falls back to getTextContent() for decorator
// nodes, which is '' for images and page breaks, so without these both
// silently vanish from exported/copied Markdown. They are export-only: the
// regExp never matches, so typing Markdown never creates these nodes.
const NEVER_MATCHES = /(?!)/;

/** Escapes characters that would end or break the `[alt]` part of an image. */
export function escapeMarkdownAlt(alt: string): string {
  return alt.replace(/[\\[\]]/g, '\\$&').replace(/\s*\n\s*/g, ' ');
}

/** Wraps destinations containing spaces or parentheses in `<...>` (CommonMark). */
export function formatMarkdownDestination(src: string): string {
  return /[\s()<>]/.test(src) ? `<${src.replace(/[<>]/g, encodeURIComponent)}>` : src;
}

function formatMarkdownImage(node: ImageNode): string {
  return `![${escapeMarkdownAlt(node.__alt)}](${formatMarkdownDestination(node.__src)})`;
}

export const IMAGE_EXPORT_TRANSFORMER: ElementTransformer = {
  dependencies: [ImageNode],
  export: (node) => ($isImageNode(node) ? formatMarkdownImage(node) : null),
  regExp: NEVER_MATCHES,
  replace: () => false,
  type: 'element',
};

// Markdown has no page break; this raw-HTML form is honoured by common
// Markdown-to-PDF/print tools and is invisible in ordinary renderers.
export const PAGE_BREAK_MARKDOWN = '<div style="page-break-after: always;"></div>';

export const PAGE_BREAK_EXPORT_TRANSFORMER: ElementTransformer = {
  dependencies: [PageBreakNode],
  export: (node) => ($isPageBreakNode(node) ? PAGE_BREAK_MARKDOWN : null),
  regExp: NEVER_MATCHES,
  replace: () => false,
  type: 'element',
};

type ExportChildren = (node: ElementNode) => string;

/** The text of each block inside a table cell; list items count as blocks. */
function $cellLines(node: LexicalNode, exportChildren: ExportChildren): string[] {
  if ($isImageNode(node)) return [formatMarkdownImage(node)];
  if (!$isElementNode(node)) return [node.getTextContent()];
  const children = node.getChildren();
  const holdsBlocks = children.some(
    (child) => $isImageNode(child) || ($isElementNode(child) && !child.isInline()),
  );
  return holdsBlocks
    ? children.flatMap((child) => $cellLines(child, exportChildren))
    : [exportChildren(node)];
}

/** A table cell is a single line in Markdown, and `|` would end it early. */
function formatMarkdownCell(lines: string[]): string {
  return lines
    .map((line) => line.trim())
    .filter(Boolean)
    .join('\n')
    .replace(/\|/g, '\\|')
    .replace(/\n/g, '<br>');
}

/** Cell texts by row; the extra slots a merged cell spans are left empty. */
function $tableGrid(table: TableNode, exportChildren: ExportChildren): string[][] {
  const rows = table.getChildren().filter($isTableRowNode);
  const grid: string[][] = rows.map(() => []);
  rows.forEach((row, rowIndex) => {
    let column = 0;
    for (const cell of row.getChildren().filter($isTableCellNode)) {
      while (grid[rowIndex][column] !== undefined) column += 1;
      const lastRow = Math.min(rowIndex + cell.getRowSpan(), rows.length);
      for (let r = rowIndex; r < lastRow; r += 1) {
        for (let c = column; c < column + cell.getColSpan(); c += 1) grid[r][c] = '';
      }
      grid[rowIndex][column] = formatMarkdownCell($cellLines(cell, exportChildren));
    }
  });
  return grid;
}

/**
 * Tables as GitHub-flavoured Markdown. The first row is always the header,
 * because Markdown tables cannot do without one.
 */
export const TABLE_EXPORT_TRANSFORMER: ElementTransformer = {
  dependencies: [TableNode],
  export: (node, exportChildren) => {
    if (!$isTableNode(node)) return null;
    const grid = $tableGrid(node, exportChildren);
    const width = Math.max(0, ...grid.map((row) => row.length));
    if (width === 0) return null;
    const lines = grid.map((row) =>
      `| ${Array.from({ length: width }, (_, column) => row[column] ?? '').join(' | ')} |`);
    lines.splice(1, 0, `| ${Array<string>(width).fill('---').join(' | ')} |`);
    return lines.join('\n');
  },
  regExp: NEVER_MATCHES,
  replace: () => false,
  type: 'element',
};

// `***` rather than `---`: if blocks ever end up on adjacent lines (e.g. a
// tool that collapses blank lines), `---` under a paragraph line would turn
// that paragraph into a setext <h2>, while `***` stays a thematic break.
export const HORIZONTAL_RULE_MARKDOWN = '***';

/**
 * Divider: typing `---`, `***` or `___` followed by a space on an empty line
 * inserts a horizontal rule (as advertised in the slash menu), and dividers
 * are exported as a Markdown thematic break instead of a blank line.
 */
export const HORIZONTAL_RULE_TRANSFORMER: ElementTransformer = {
  dependencies: [HorizontalRuleNode],
  export: (node) => ($isHorizontalRuleNode(node) ? HORIZONTAL_RULE_MARKDOWN : null),
  regExp: /^(---|\*\*\*|___)\s?$/,
  replace: (parentNode, _children, _match, isImport) => {
    const rule = $createHorizontalRuleNode();
    if (isImport || parentNode.getNextSibling() !== null) {
      parentNode.replace(rule);
    } else {
      // Last block: keep an empty paragraph after the rule to type into.
      parentNode.insertBefore(rule);
    }
    rule.selectNext();
  },
  type: 'element',
};

/** Transformers for Markdown typing shortcuts in the editor. */
export const MARKDOWN_SHORTCUT_TRANSFORMERS: Transformer[] = [
  HORIZONTAL_RULE_TRANSFORMER,
  ...TRANSFORMERS,
];

export const MARKDOWN_EXPORT_TRANSFORMERS: Transformer[] = [
  IMAGE_EXPORT_TRANSFORMER,
  PAGE_BREAK_EXPORT_TRANSFORMER,
  TABLE_EXPORT_TRANSFORMER,
  ...MARKDOWN_SHORTCUT_TRANSFORMERS,
];

/** Must be called inside `editor.read()` / `editorState.read()`. */
export function $exportMarkdown(): string {
  return $convertToMarkdownString(MARKDOWN_EXPORT_TRANSFORMERS);
}
