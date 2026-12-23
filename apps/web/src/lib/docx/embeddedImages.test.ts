import { describe, it, expect, vi } from 'vitest';
import { Document, ImageRun, Packer, Paragraph, TextRun } from 'docx';
import { createEditor, $getRoot, type LexicalEditor } from 'lexical';
import { EDITOR_NODES } from '../../constants/editor';
import { importDocx } from '../docxImport';
import { storeEmbeddedImages } from './embeddedImages';

// Vitest resolves mammoth's Node build, which reads a Buffer rather than the
// browser build's ArrayBuffer
vi.mock('mammoth', async (importOriginal) => {
  const { default: real } = await importOriginal<{ default: typeof import('mammoth') }>();
  return {
    default: {
      convertToHtml: (input: { arrayBuffer: ArrayBuffer }, options?: Parameters<typeof real.convertToHtml>[1]) =>
        real.convertToHtml({ buffer: Buffer.from(input.arrayBuffer) }, options),
    },
  };
});

const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
const A = `data:image/png;base64,${btoa('a')}`;
const B = `data:image/jpeg;base64,${btoa('b')}`;
const URL_A = 'http://api/uploads/a.png';

describe('storeEmbeddedImages', () => {
  it('leaves html without embedded images untouched', async () => {
    const store = vi.fn();
    const html = '<p>data: none <img src="http://x/y.png"></p>';
    expect(await storeEmbeddedImages(html, store)).toEqual({ html, total: 0, skipped: 0, reason: null });
    expect(store).not.toHaveBeenCalled();
  });

  it('uploads the decoded image and splits the paragraph around it', async () => {
    const store = vi.fn((_file: File) => Promise.resolve(URL_A));
    const { html } = await storeEmbeddedImages(`<p>x<img alt="Cat" src="${A}">y</p>`, store);
    expect(html).toBe(`<p>x</p><img alt="Cat" src="${URL_A}"><p>y</p>`);
    const [file] = store.mock.calls[0];
    expect(file.type).toBe('image/png');
    expect(file.size).toBe(1);
  });

  it('stores a repeated image once', async () => {
    const store = vi.fn((_file: File) => Promise.resolve(URL_A));
    const { html, total } = await storeEmbeddedImages(`<p><img src="${A}"></p><p><img src="${A}"></p>`, store);
    expect(html).toBe(`<img src="${URL_A}"><img src="${URL_A}">`);
    expect(total).toBe(2);
    expect(store).toHaveBeenCalledTimes(1);
  });

  it('leaves out images that fail and reports why', async () => {
    const store = (file: File) =>
      file.type === 'image/png' ? Promise.resolve(URL_A) : Promise.reject(new Error('File too large'));
    expect(await storeEmbeddedImages(`<p>x<img src="${B}"></p><p><img src="${A}"></p>`, store)).toEqual({
      html: `<p>x</p><img src="${URL_A}">`, total: 2, skipped: 1, reason: 'File too large',
    });
  });

  it('continues the numbering of a list split by an image', async () => {
    const { html } = await storeEmbeddedImages(
      `<ol><li>One</li><li>Two<img src="${A}"></li><li>Three</li></ol>`, () => Promise.resolve(URL_A),
    );
    expect(html).toBe(`<ol><li>One</li><li>Two</li></ol><img src="${URL_A}"><ol start="3"><li>Three</li></ol>`);
  });

  it('keeps an image inside its table cell', async () => {
    const { html } = await storeEmbeddedImages(
      `<table><tbody><tr><td><p><img src="${A}"></p></td></tr></tbody></table>`, () => Promise.resolve(URL_A),
    );
    expect(html).toBe(`<table><tbody><tr><td><img src="${URL_A}"></td></tr></tbody></table>`);
  });

  it('never runs more than four uploads at a time', async () => {
    let running = 0;
    let peak = 0;
    const store = async () => {
      peak = Math.max(peak, ++running);
      await new Promise((resolve) => { setTimeout(resolve, 1); });
      running--;
      return URL_A;
    };
    const images = Array.from({ length: 10 }, (_, i) => `<img src="data:image/png;base64,${btoa(String(i))}">`);
    expect((await storeEmbeddedImages(images.join(''), store)).skipped).toBe(0);
    expect(peak).toBe(4);
  });
});

describe('importDocx', () => {
  async function wordFile(): Promise<File> {
    const image = new ImageRun({
      type: 'png',
      data: Uint8Array.from(atob(PNG), (c) => c.charCodeAt(0)),
      transformation: { width: 10, height: 10 },
    });
    const document = new Document({
      sections: [{ children: [new Paragraph({ children: [new TextRun('Before'), image, new TextRun('After')] })] }],
    });
    const buffer = await Packer.toArrayBuffer(document);
    const file = new File([], 'doc.docx');
    Object.defineProperty(file, 'arrayBuffer', { value: async () => buffer });
    return file;
  }

  function content(editor: LexicalEditor) {
    return editor.getEditorState().read(() => $getRoot().getChildren().map((n) => {
      const json = n.exportJSON() as { type: string; src?: string };
      return json.src ?? `${json.type}:${n.getTextContent()}`;
    }));
  }

  it('puts the images of a real .docx in the document, in place', async () => {
    const editor = createEditor({ nodes: EDITOR_NODES, onError: (e) => { throw e; } });
    const result = await importDocx(editor, await wordFile(), () => Promise.resolve(URL_A));
    await Promise.resolve();
    expect(result).toEqual({ total: 1, skipped: 0, reason: null });
    expect(content(editor)).toEqual(['paragraph:Before', URL_A, 'paragraph:After']);
  });

  it('still imports the text when the images cannot be uploaded', async () => {
    const editor = createEditor({ nodes: EDITOR_NODES, onError: (e) => { throw e; } });
    const result = await importDocx(editor, await wordFile(), () => Promise.reject(new Error('Sign in to upload images')));
    await Promise.resolve();
    expect(result).toEqual({ total: 1, skipped: 1, reason: 'Sign in to upload images' });
    expect(content(editor)).toEqual(['paragraph:BeforeAfter']);
  });
});
