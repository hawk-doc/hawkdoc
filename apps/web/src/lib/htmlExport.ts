import { $generateHtmlFromNodes } from '@lexical/html';
import type { LexicalEditor } from 'lexical';
import { PAGE_BREAK_ATTRIBUTE } from '../constants/pageBreak';

const HTML_ESCAPES: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

/** Escape text so it can be placed in HTML content or a quoted attribute. */
export function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (char) => HTML_ESCAPES[char]);
}

/**
 * Minimal, self-contained styles for the exported file. The body
 * carries no editor classes (see $exportHtmlBody), so these target plain
 * elements (plus the template-variable chip) to keep the export readable in
 * any browser, on phones, and when printed.
 */
export const HTML_EXPORT_STYLES = [
  'body{max-width:720px;margin:0 auto;padding:32px 16px;font:16px/1.6 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;color:#1f2937;background:#fff;overflow-wrap:break-word}',
  'h1,h2,h3{line-height:1.25;margin:1.5em 0 .5em}',
  'p,ul,ol,blockquote,pre,table{margin:0 0 1em}',
  // Keeps repeated spaces and tabs, which the editor also shows as typed
  'p,h1,h2,h3,li,blockquote{white-space:pre-wrap}',
  // The item that only wraps a nested list; its own marker would be a stray bullet
  'li:has(>ul:first-child,>ol:first-child){list-style:none}',
  'li>ul,li>ol{margin-bottom:0}',
  'a{color:#2563eb}',
  'img{max-width:100%;height:auto}',
  'blockquote{margin-left:0;padding-left:1em;border-left:3px solid #d1d5db;color:#4b5563}',
  'code{font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:.9em;background:#f3f4f6;padding:.1em .3em;border-radius:4px}',
  'pre{font:.9em/1.6 ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;white-space:pre-wrap;padding:12px 16px;background:#f3f4f6;border-radius:6px;overflow-x:auto}',
  'hr{border:0;border-top:1px solid #e5e7eb;margin:2em 0}',
  `hr[${PAGE_BREAK_ATTRIBUTE}]{border-top-style:dashed;break-after:page}`,
  'table{border-collapse:collapse;width:100%}',
  'th,td{border:1px solid #d1d5db;padding:6px 10px;text-align:left;vertical-align:top}',
  'th{background:#f3f4f6}',
  'td>:last-child,th>:last-child{margin-bottom:0}',
  '.template-variable{background:#eef2ff;color:#4338ca;border-radius:4px;padding:0 .3em;font-size:.9em}',
  `@media print{body{max-width:none;padding:0}a{color:inherit}hr[${PAGE_BREAK_ATTRIBUTE}]{border:0;margin:0}}`,
].join('\n');

/**
 * A standalone HTML file for the HTML export. The title is user text, so it is
 * escaped: a title such as `Q&A </title><script>…` must not end the <title>
 * early or inject markup. The body comes from $exportHtmlBody.
 */
export function buildHtmlDocument(title: string, bodyHtml: string): string {
  const head = [
    '<meta charset="UTF-8">',
    '<meta name="viewport" content="width=device-width, initial-scale=1">',
    `<title>${escapeHtml(title)}</title>`,
    `<style>\n${HTML_EXPORT_STYLES}\n</style>`,
  ].join('\n');
  return `<!DOCTYPE html>\n<html lang="en">\n<head>\n${head}\n</head>\n<body>\n${bodyHtml}\n</body>\n</html>`;
}

/** Attributes that only mean something to the editor. */
const EDITOR_ATTRIBUTES = ['spellcheck', 'tabindex', 'data-highlight-language', '__lexicallisttype'];

/** Inline styles Lexical puts on every table cell; the stylesheet covers them. */
const DEFAULT_CELL_STYLES: Record<string, string> = {
  border: '1px solid black',
  width: '75px',
  'vertical-align': 'top',
  'text-align': 'start',
  'background-color': 'rgb(242, 243, 245)',
};

function unwrap(element: Element): void {
  element.replaceWith(...Array.from(element.childNodes));
}

/**
 * Lexical writes bold as <b><strong> and italic as <i><em>, but bold italic as
 * <i><b><strong>: drop the outer tag only when its semantic twin is inside.
 */
function preferSemanticTag(body: HTMLElement, tag: 'b' | 'i', semanticTag: 'strong' | 'em'): void {
  body.querySelectorAll(tag).forEach((element) => {
    if (!element.querySelector(semanticTag)) {
      const semantic = body.ownerDocument.createElement(semanticTag);
      semantic.append(...Array.from(element.childNodes));
      element.append(semantic);
    }
    unwrap(element);
  });
}

function cleanElement(element: HTMLElement): void {
  if (!element.classList.contains('template-variable')) element.removeAttribute('class');
  EDITOR_ATTRIBUTES.forEach((name) => element.removeAttribute(name));

  element.style.removeProperty('white-space');
  if (element.matches('td, th')) {
    Object.entries(DEFAULT_CELL_STYLES).forEach(([property, value]) => {
      if (element.style.getPropertyValue(property) === value) element.style.removeProperty(property);
    });
  }
  if (element.style.length === 0) element.removeAttribute('style');
}

/**
 * The document as plain semantic HTML, built from the editor state rather than
 * the live DOM: that DOM carries contenteditable wrappers and selection
 * outlines, and shows underline and strikethrough only through app classes.
 *
 * Must be called inside `editor.read()` / `editorState.read()`.
 */
export function $exportHtmlBody(editor: LexicalEditor): string {
  const { body } = new DOMParser().parseFromString($generateHtmlFromNodes(editor), 'text/html');

  body.querySelectorAll<HTMLElement>('*').forEach(cleanElement);
  preferSemanticTag(body, 'b', 'strong');
  preferSemanticTag(body, 'i', 'em');
  body.querySelectorAll('span').forEach((element) => {
    if (element.attributes.length === 0) unwrap(element);
  });
  body.normalize();

  return body.innerHTML;
}
