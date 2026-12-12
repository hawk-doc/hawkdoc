import { describe, it, expect } from 'vitest';
import { createEditor, $getRoot, $createParagraphNode, $createTextNode, type LexicalNode } from 'lexical';
import { $createHeadingNode } from '@lexical/rich-text';
import { EDITOR_NODES, EDITOR_THEME } from '../constants/editor';
import { $createImageNode } from '../nodes/ImageNode';
import { $createPageBreakNode } from '../nodes/PageBreakNode';
import { $createTemplateVariableNode } from '../nodes/TemplateVariableNode';
import {
  $exportMarkdown,
  escapeMarkdownAlt,
  formatMarkdownDestination,
  PAGE_BREAK_MARKDOWN,
} from './markdownExport';

function exportBlocks(build: () => LexicalNode[]): string {
  const editor = createEditor({
    namespace: 'HawkDoc',
    nodes: EDITOR_NODES,
    theme: EDITOR_THEME,
    onError: (error: Error) => { throw error; },
  });
  editor.update(() => { $getRoot().append(...build()); }, { discrete: true });
  let md = '';
  editor.getEditorState().read(() => { md = $exportMarkdown(); });
  return md;
}

function paragraph(text: string) {
  return $createParagraphNode().append($createTextNode(text));
}

describe('$exportMarkdown', () => {
  it('keeps images as Markdown image syntax', () => {
    const md = exportBlocks(() => [
      paragraph('Before'),
      $createImageNode('http://localhost:3001/uploads/a.png', 'chart.png'),
      paragraph('After'),
    ]);
    expect(md).toContain('![chart.png](http://localhost:3001/uploads/a.png)');
    expect(md.indexOf('Before')).toBeLessThan(md.indexOf('![chart.png]'));
    expect(md.indexOf('![chart.png]')).toBeLessThan(md.indexOf('After'));
  });

  it('keeps page breaks between the blocks they separate', () => {
    const md = exportBlocks(() => [paragraph('Page one'), $createPageBreakNode(), paragraph('Page two')]);
    expect(md).toContain(PAGE_BREAK_MARKDOWN);
    expect(md.indexOf('Page one')).toBeLessThan(md.indexOf(PAGE_BREAK_MARKDOWN));
    expect(md.indexOf(PAGE_BREAK_MARKDOWN)).toBeLessThan(md.indexOf('Page two'));
  });

  it('still exports the built-in block types and template variables', () => {
    const md = exportBlocks(() => [
      $createHeadingNode('h1').append($createTextNode('Title')),
      $createParagraphNode().append($createTextNode('Dear '), $createTemplateVariableNode('name')),
    ]);
    expect(md).toContain('# Title');
    expect(md).toContain('Dear {{name}}');
  });
});

describe('escapeMarkdownAlt', () => {
  it('escapes brackets and backslashes and flattens line breaks', () => {
    expect(escapeMarkdownAlt('a [b] \\c\nd')).toBe('a \\[b\\] \\\\c d');
  });
});

describe('formatMarkdownDestination', () => {
  it('leaves plain URLs alone', () => {
    expect(formatMarkdownDestination('https://x.test/a.png')).toBe('https://x.test/a.png');
  });

  it('wraps URLs with spaces or parentheses in angle brackets', () => {
    expect(formatMarkdownDestination('https://x.test/my file (1).png')).toBe('<https://x.test/my file (1).png>');
    expect(formatMarkdownDestination('https://x.test/a<b>.png')).toBe('<https://x.test/a%3Cb%3E.png>');
  });
});
