import { $convertToMarkdownString, TRANSFORMERS, type ElementTransformer, type Transformer } from '@lexical/markdown';
import {
  $createHorizontalRuleNode,
  $isHorizontalRuleNode,
  HorizontalRuleNode,
} from '@lexical/react/LexicalHorizontalRuleNode';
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

export const IMAGE_EXPORT_TRANSFORMER: ElementTransformer = {
  dependencies: [ImageNode],
  export: (node) =>
    $isImageNode(node)
      ? `![${escapeMarkdownAlt(node.__alt)}](${formatMarkdownDestination(node.__src)})`
      : null,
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
  ...MARKDOWN_SHORTCUT_TRANSFORMERS,
];

/** Must be called inside `editor.read()` / `editorState.read()`. */
export function $exportMarkdown(): string {
  return $convertToMarkdownString(MARKDOWN_EXPORT_TRANSFORMERS);
}
