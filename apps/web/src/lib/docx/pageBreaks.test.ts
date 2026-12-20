import { describe, it, expect, vi } from 'vitest';
import { Packer } from 'docx';
import { createEditor, $getRoot, $insertNodes } from 'lexical';
import { $generateNodesFromDOM, $generateHtmlFromNodes } from '@lexical/html';
import { EDITOR_NODES } from '../../constants/editor';
import { $createPageBreakNode } from '../../nodes/PageBreakNode';
import { buildDocument } from './render';
import { docxToHtml, liftPageBreaks } from './import';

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

const BR = '<br class="word-page-break">';
const HR = '<hr data-page-break="">';

function newEditor() {
  return createEditor({ nodes: EDITOR_NODES, onError: (e) => { throw e; } });
}

/** The top-level node types the editor ends up with after importing html */
function importTypes(html: string): string[] {
  const editor = newEditor();
  let types: string[] = [];
  editor.update(
    () => {
      const dom = new DOMParser().parseFromString(html, 'text/html');
      const root = $getRoot();
      root.clear();
      root.select();
      $insertNodes($generateNodesFromDOM(editor, dom));
      types = root.getChildren().map((node) => node.getType());
    },
    { discrete: true },
  );
  return types;
}

describe('liftPageBreaks', () => {
  it('leaves html without page breaks untouched', () => {
    expect(liftPageBreaks('<p>One<br>Two</p>')).toBe('<p>One<br>Two</p>');
  });

  it('replaces a paragraph holding only a page break with the break', () => {
    expect(liftPageBreaks(`<p>One</p><p>${BR}</p><p>Two</p>`)).toBe(`<p>One</p>${HR}<p>Two</p>`);
  });

  it('splits a paragraph and its inline formatting around a page break', () => {
    expect(liftPageBreaks(`<p><strong>Two${BR}Three</strong> four</p>`)).toBe(
      `<p><strong>Two</strong></p>${HR}<p><strong>Three</strong> four</p>`,
    );
  });

  it('drops the empty half when the break starts a heading', () => {
    expect(liftPageBreaks(`<h1>${BR}Head</h1>`)).toBe(`${HR}<h1>Head</h1>`);
  });

  it('splits a list around a break inside an item', () => {
    expect(liftPageBreaks(`<ul><li>a${BR}b</li></ul>`)).toBe(`<ul><li>a</li></ul>${HR}<ul><li>b</li></ul>`);
  });

  it('keeps ordinary line breaks and images', () => {
    expect(liftPageBreaks(`<p>${BR}<br>x</p><p><img src="a.png">${BR}</p>`)).toBe(
      `${HR}<p><br>x</p><p><img src="a.png"></p>${HR}`,
    );
  });
});

describe('PageBreakNode HTML', () => {
  it('imports <hr data-page-break> as a page break but a plain <hr> as a divider', () => {
    expect(importTypes(`<p>a</p>${HR}<p>b</p><hr><p>c</p>`)).toEqual([
      'paragraph', 'page-break', 'paragraph', 'horizontalrule', 'paragraph',
    ]);
  });

  it('exports a page break that imports back as one', () => {
    const editor = newEditor();
    let html = '';
    editor.update(
      () => {
        $getRoot().clear().append($createPageBreakNode());
        html = $generateHtmlFromNodes(editor, null);
      },
      { discrete: true },
    );
    expect(html).toBe(HR);
    expect(importTypes(html)).toEqual(['page-break']);
  });
});

describe('Word round trip', () => {
  it('keeps a page break exported to .docx when the file is imported again', async () => {
    const document = await buildDocument(
      [
        { kind: 'paragraph', runs: [{ text: 'Before' }] },
        { kind: 'pageBreak' },
        { kind: 'paragraph', runs: [{ text: 'After' }] },
      ],
      'Doc',
    );
    const buffer = await Packer.toArrayBuffer(document);
    const file = new File([], 'doc.docx');
    Object.defineProperty(file, 'arrayBuffer', { value: async () => buffer });

    const html = await docxToHtml(file);
    expect(html).toContain(HR);
    expect(importTypes(html)).toEqual(['heading', 'paragraph', 'page-break', 'paragraph']);
  });
});
