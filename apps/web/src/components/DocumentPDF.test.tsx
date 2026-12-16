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
});
