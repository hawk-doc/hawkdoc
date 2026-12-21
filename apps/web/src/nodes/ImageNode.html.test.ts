import { describe, it, expect } from 'vitest';
import { createEditor, $getRoot, $insertNodes, $createParagraphNode, $createTextNode } from 'lexical';
import { $generateNodesFromDOM, $generateHtmlFromNodes } from '@lexical/html';
import { EDITOR_NODES } from '../constants/editor';
import { $createImageNode, $isImageNode } from './ImageNode';
import { isImportableImageSrc } from '../lib/imageSrc';

function newEditor() {
  return createEditor({ nodes: EDITOR_NODES, onError: (e) => { throw e; } });
}

/** Every ImageNode (src, alt) the editor holds after importing html */
function importImages(html: string): Array<[string, string]> {
  const editor = newEditor();
  const images: Array<[string, string]> = [];
  editor.update(
    () => {
      const dom = new DOMParser().parseFromString(html, 'text/html');
      const root = $getRoot();
      root.clear();
      root.select();
      $insertNodes($generateNodesFromDOM(editor, dom));
      const visit = (nodes: ReturnType<typeof root.getChildren>) => {
        for (const node of nodes) {
          if ($isImageNode(node)) images.push([node.__src, node.__alt]);
          if ('getChildren' in node && typeof node.getChildren === 'function') visit(node.getChildren());
        }
      };
      visit(root.getChildren());
    },
    { discrete: true },
  );
  return images;
}

describe('isImportableImageSrc', () => {
  it.each([
    'https://example.com/a.png',
    'http://example.com/a.png',
    '/uploads/a.png',
    '//cdn.example.com/a.png',
    '  https://example.com/a.png  ',
  ])('accepts %s', (src) => {
    expect(isImportableImageSrc(src)).toBe(true);
  });

  it.each([
    'data:image/png;base64,AAAA',
    'blob:https://example.com/123',
    'javascript:alert(1)',
    'a.png',
    '',
    '   ',
    null,
    undefined,
  ])('rejects %s', (src) => {
    expect(isImportableImageSrc(src)).toBe(false);
  });
});

describe('ImageNode HTML', () => {
  it('exports an <img> with src and alt instead of an empty <div>', () => {
    const editor = newEditor();
    let html = '';
    editor.update(
      () => {
        $getRoot().clear().append($createImageNode('https://example.com/a.png', 'A "cat" & dog'));
        html = $generateHtmlFromNodes(editor, null);
      },
      { discrete: true },
    );
    const img = new DOMParser().parseFromString(html, 'text/html').querySelector('img');
    expect(img?.getAttribute('src')).toBe('https://example.com/a.png');
    expect(img?.getAttribute('alt')).toBe('A "cat" & dog');
  });

  it('round-trips an exported image back into an ImageNode', () => {
    const editor = newEditor();
    let html = '';
    editor.update(
      () => {
        const paragraph = $createParagraphNode().append($createTextNode('Before'));
        $getRoot().clear().append(paragraph, $createImageNode('/uploads/a.png', 'Chart'));
        html = $generateHtmlFromNodes(editor, null);
      },
      { discrete: true },
    );
    expect(importImages(html)).toEqual([['/uploads/a.png', 'Chart']]);
  });

  it('imports pasted <img> tags, including ones inside paragraphs', () => {
    expect(
      importImages('<p>Hi <img src="https://example.com/a.png" alt="A"></p><img src="/uploads/b.png">'),
    ).toEqual([
      ['https://example.com/a.png', 'A'],
      ['/uploads/b.png', ''],
    ]);
  });

  it('drops base64 and unsafe images rather than storing them', () => {
    expect(
      importImages('<p><img src="data:image/png;base64,AAAA" alt="x"><img src="javascript:alert(1)">text</p>'),
    ).toEqual([]);
  });
});
