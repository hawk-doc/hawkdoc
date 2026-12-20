import mammoth from 'mammoth';
import { PAGE_BREAK_ATTRIBUTE } from '../../constants/pageBreak';

/** Word files above this are refused rather than freezing the tab */
export const MAX_DOCX_BYTES = 10 * 1024 * 1024;

export class DocxImportError extends Error {}

const WORD_PAGE_BREAK_CLASS = 'word-page-break';

/**
 * Word puts page breaks inside paragraphs, but the editor's page break is a
 * block. Each break becomes a top-level `<hr data-page-break>`, splitting the
 * blocks around it, and halves left empty by the split are dropped.
 */
export function liftPageBreaks(html: string): string {
  if (!html.includes(WORD_PAGE_BREAK_CLASS)) return html;
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const { body } = doc;

  for (const marker of body.querySelectorAll(`br.${WORD_PAGE_BREAK_CLASS}`)) {
    const pageBreak = doc.createElement('hr');
    pageBreak.setAttribute(PAGE_BREAK_ATTRIBUTE, '');
    marker.replaceWith(pageBreak);

    let parent = pageBreak.parentElement;
    while (parent && parent !== body) {
      // Everything after the break moves into a copy of its parent
      const tail = parent.cloneNode(false) as Element;
      while (pageBreak.nextSibling) tail.appendChild(pageBreak.nextSibling);
      parent.after(pageBreak, tail);
      if (isEmpty(tail)) tail.remove();
      if (isEmpty(parent)) parent.remove();
      parent = pageBreak.parentElement;
    }
  }
  return body.innerHTML;
}

function isEmpty(element: Element): boolean {
  return element.textContent === '' && element.querySelector('img, br, hr') === null;
}

const DOCX_MIME = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

/**
 * Converts a .docx to HTML. Word's own markup is far richer than the editor's
 * model, so mammoth maps the styles that matter to plain HTML and drops the
 * rest — the same trade-off Lexical's HTML import makes on the other side.
 */
export async function docxToHtml(file: File): Promise<string> {
  if (file.size > MAX_DOCX_BYTES) {
    throw new DocxImportError(`That file is ${Math.round(file.size / 1024 / 1024)}MB. The limit is ${MAX_DOCX_BYTES / 1024 / 1024}MB.`);
  }
  // .doc is a different (binary) format that mammoth can't read
  if (file.type !== DOCX_MIME && !file.name.toLowerCase().endsWith('.docx')) {
    throw new DocxImportError('That file is not a .docx. Word 97-2003 documents (.doc) need converting first.');
  }

  try {
    const arrayBuffer = await file.arrayBuffer();
    const { value } = await mammoth.convertToHtml(
      { arrayBuffer },
      {
        styleMap: [
          "p[style-name='Title'] => h1:fresh",
          "p[style-name='Subtitle'] => h2:fresh",
          "p[style-name='Quote'] => blockquote:fresh",
          "p[style-name='Intense Quote'] => blockquote:fresh",
          "p[style-name='Code'] => pre:fresh",
          // Dropped by default. A <br> stays where Word put it (an <hr> would
          // be moved by the HTML parser), and liftPageBreaks makes it a block.
          `br[type='page'] => br.${WORD_PAGE_BREAK_CLASS}`,
        ],
      },
    );
    return liftPageBreaks(value);
  } catch (err) {
    throw new DocxImportError(
      err instanceof Error && /zip|corrupt|end of central directory/i.test(err.message)
        ? "That file doesn't look like a readable .docx."
        : 'Could not read that Word document.',
    );
  }
}
