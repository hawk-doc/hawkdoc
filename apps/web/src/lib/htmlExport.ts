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
 * Minimal, self-contained styles for the exported file. The body is the
 * editor's DOM, whose Tailwind classes don't exist outside the app, so these
 * target plain elements (plus the template-variable chip) to keep the export
 * readable in any browser, on phones, and when printed.
 */
export const HTML_EXPORT_STYLES = [
  'body{max-width:720px;margin:0 auto;padding:32px 16px;font:16px/1.6 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;color:#1f2937;background:#fff;overflow-wrap:break-word}',
  'h1,h2,h3{line-height:1.25;margin:1.5em 0 .5em}',
  'p,ul,ol,blockquote,pre,table{margin:0 0 1em}',
  'a{color:#2563eb}',
  'img{max-width:100%;height:auto}',
  'blockquote{margin-left:0;padding-left:1em;border-left:3px solid #d1d5db;color:#4b5563}',
  'code{font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:.9em;background:#f3f4f6;padding:.1em .3em;border-radius:4px}',
  'pre,code[spellcheck]{display:block;white-space:pre-wrap;padding:12px 16px;background:#f3f4f6;border-radius:6px;overflow-x:auto}',
  'hr{border:0;border-top:1px solid #e5e7eb;margin:2em 0}',
  'table{border-collapse:collapse;width:100%}',
  'th,td{border:1px solid #d1d5db;padding:6px 10px;text-align:left;vertical-align:top}',
  '.template-variable{background:#eef2ff;color:#4338ca;border-radius:4px;padding:0 .3em;font-size:.9em}',
  '@media print{body{max-width:none;padding:0}a{color:inherit}}',
].join('\n');

/**
 * A standalone HTML file for the HTML export. The title is user text, so it is
 * escaped: a title such as `Q&A </title><script>…` must not end the <title>
 * early or inject markup. The body is the editor's own rendered DOM.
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
