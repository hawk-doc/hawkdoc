import { $convertToMarkdownString, TRANSFORMERS, type ElementTransformer, type Transformer } from '@lexical/markdown';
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

export const MARKDOWN_EXPORT_TRANSFORMERS: Transformer[] = [
  IMAGE_EXPORT_TRANSFORMER,
  PAGE_BREAK_EXPORT_TRANSFORMER,
  ...TRANSFORMERS,
];

/** Must be called inside `editor.read()` / `editorState.read()`. */
export function $exportMarkdown(): string {
  return $convertToMarkdownString(MARKDOWN_EXPORT_TRANSFORMERS);
}
