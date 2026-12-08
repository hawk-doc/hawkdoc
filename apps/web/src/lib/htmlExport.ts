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
 * A standalone HTML file for the HTML export. The title is user text, so it is
 * escaped: a title such as `Q&A </title><script>…` must not end the <title>
 * early or inject markup. The body is the editor's own rendered DOM.
 */
export function buildHtmlDocument(title: string, bodyHtml: string): string {
  return `<!DOCTYPE html>\n<html lang="en">\n<head><meta charset="UTF-8"><title>${escapeHtml(title)}</title></head>\n<body>\n${bodyHtml}\n</body>\n</html>`;
}
