import { describe, expect, it, vi } from 'vitest';
import { isValidElement, type ReactNode } from 'react';

// The real renderer lays out PDFs; these tests only read the element tree
vi.mock('@react-pdf/renderer', () => ({
  Document: 'Document',
  Page: 'Page',
  Text: 'Text',
  View: 'View',
  Image: 'Image',
  StyleSheet: { create: <T,>(styles: T): T => styles },
}));

import { DocumentPDF, type EditorRoot } from './DocumentPDF';

interface PdfText {
  text: string;
  style: unknown;
}

/** Every <Text> in the tree, with its children joined into one string */
function textsOf(node: ReactNode): PdfText[] {
  if (Array.isArray(node)) return node.flatMap(textsOf);
  if (!isValidElement<{ children?: ReactNode; style?: unknown }>(node)) return [];
  if (node.type === 'Text') {
    const children = node.props.children;
    const text = Array.isArray(children) ? children.join('') : String(children ?? '');
    return [{ text, style: node.props.style }];
  }
  return textsOf(node.props.children);
}

function render(children: EditorRoot['root']['children']): PdfText[] {
  const tree = DocumentPDF({ editorState: { root: { children } }, title: 'Doc' });
  // Drop the title, which every first page carries
  return textsOf(tree).slice(1);
}

const text = (value: string) => ({ type: 'text', text: value });

describe('DocumentPDF', () => {
  it('keeps code blocks, one line per line', () => {
    const [code] = render([
      {
        type: 'code',
        children: [
          { type: 'code-highlight', text: 'const' },
          { type: 'code-highlight', text: ' a = 1;' },
          { type: 'linebreak' },
          { type: 'tab', text: '\t' },
          { type: 'code-highlight', text: 'return a;' },
        ],
      },
    ]);
    expect(code?.text).toBe('const a = 1;\n\treturn a;');
    expect(code?.style).toMatchObject({ fontFamily: 'Courier' });
  });

  it('keeps Shift+Enter line breaks inside a paragraph', () => {
    const [paragraph] = render([
      { type: 'paragraph', children: [text('first line'), { type: 'linebreak' }, text('second line')] },
    ]);
    expect(paragraph?.text).toBe('first line\nsecond line');
  });

  it('still drops blocks with nothing to show', () => {
    const texts = render([
      { type: 'paragraph', children: [] },
      { type: 'code', children: [{ type: 'linebreak' }] },
      { type: 'paragraph', children: [text('kept')] },
    ]);
    expect(texts.map((t) => t.text)).toEqual(['kept']);
  });

  it('writes template variables as their placeholder', () => {
    const [paragraph] = render([
      { type: 'paragraph', children: [text('Hi '), { type: 'template-variable', variableName: 'name' }] },
    ]);
    expect(paragraph?.text).toBe('Hi {{name}}');
  });

  type PdfNode = EditorRoot['root']['children'][number];
  const item = (...children: PdfNode[]): PdfNode => ({ type: 'listitem', children });

  it('numbers ordered lists, honouring the start number', () => {
    const texts = render([
      { type: 'list', listType: 'number', start: 3, children: [item(text('a')), item(text('b'))] },
    ]);
    expect(texts.map((t) => t.text)).toEqual(['3. a', '4. b']);
  });

  it('keeps bullets for bullet lists and boxes for check lists', () => {
    const texts = render([
      { type: 'list', listType: 'bullet', children: [item(text('dot'))] },
      {
        type: 'list',
        listType: 'check',
        children: [
          { ...item(text('done')), checked: true },
          { ...item(text('todo')), checked: false },
        ],
      },
    ]);
    expect(texts.map((t) => t.text)).toEqual(['• dot', '[x] done', '[ ] todo']);
  });

  it('prints nested list items on their own, indented lines', () => {
    const texts = render([
      {
        type: 'list',
        listType: 'number',
        children: [
          item(text('parent')),
          item({ type: 'list', listType: 'bullet', children: [item(text('child'))] }),
          item(text('next')),
        ],
      },
    ]);
    expect(texts.map((t) => t.text)).toEqual(['1. parent', '• child', '2. next']);
    expect(texts[0]?.style).toMatchObject({ marginLeft: 0 });
    expect(texts[1]?.style).toMatchObject({ marginLeft: 16 });
  });

  it('draws dividers', () => {
    const tree = DocumentPDF({
      editorState: { root: { children: [{ type: 'horizontalrule' }] } },
      title: 'Doc',
    });
    const json = JSON.stringify(tree);
    expect(json).toContain('"borderBottom":"1pt solid #d0d0d0"');
  });
});
