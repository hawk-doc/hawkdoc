import { describe, it, expect } from 'vitest';
import { createEditor, $getRoot, $createParagraphNode, $createTextNode, type LexicalNode } from 'lexical';
import { $createHeadingNode } from '@lexical/rich-text';
import { $convertFromMarkdownString, registerMarkdownShortcuts } from '@lexical/markdown';
import { $createHorizontalRuleNode, $isHorizontalRuleNode } from '@lexical/react/LexicalHorizontalRuleNode';
import { EDITOR_NODES, EDITOR_THEME } from '../constants/editor';
import { $createImageNode } from '../nodes/ImageNode';
import { $createPageBreakNode } from '../nodes/PageBreakNode';
import { $createTemplateVariableNode } from '../nodes/TemplateVariableNode';
import {
  $exportMarkdown,
  escapeMarkdownAlt,
  formatMarkdownDestination,
  HORIZONTAL_RULE_MARKDOWN,
  MARKDOWN_SHORTCUT_TRANSFORMERS,
  PAGE_BREAK_MARKDOWN,
} from './markdownExport';

function newEditor() {
  return createEditor({
    namespace: 'HawkDoc',
    nodes: EDITOR_NODES,
    theme: EDITOR_THEME,
    onError: (error: Error) => { throw error; },
  });
}

function exportBlocks(build: () => LexicalNode[]): string {
  const editor = newEditor();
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

describe('horizontal rule Markdown', () => {
  it('exports dividers as a thematic break that cannot become a setext heading', () => {
    const md = exportBlocks(() => [paragraph('Above'), $createHorizontalRuleNode(), paragraph('Below')]);
    expect(md.split('\n').filter(Boolean)).toEqual(['Above', HORIZONTAL_RULE_MARKDOWN, 'Below']);
  });

  it('imports ---, *** and ___ as dividers', () => {
    const editor = newEditor();
    editor.update(() => {
      $convertFromMarkdownString('Above\n\n---\n\n***\n\n___\n\nBelow', MARKDOWN_SHORTCUT_TRANSFORMERS);
    }, { discrete: true });
    const types = editor.getEditorState().read(() => $getRoot().getChildren().map((n) => n.getType()));
    expect(types.filter((t) => t === 'horizontalrule')).toHaveLength(3);
  });

  async function typeShortcut(prefix: string, followingBlock: boolean) {
    const editor = newEditor();
    const unregister = registerMarkdownShortcuts(editor, MARKDOWN_SHORTCUT_TRANSFORMERS);
    editor.update(() => {
      const text = $createTextNode(prefix);
      $getRoot().append($createParagraphNode().append(text));
      if (followingBlock) $getRoot().append(paragraph('Next'));
      text.select(prefix.length, prefix.length);
    }, { discrete: true });
    editor.update(() => {
      const text = $getRoot().getFirstDescendant();
      if (text === null || !('setTextContent' in text)) throw new Error('no text node');
      const typed = `${prefix} `;
      (text as ReturnType<typeof $createTextNode>).setTextContent(typed).select(typed.length, typed.length);
    }, { discrete: true });
    await Promise.resolve(); // the shortcut runs in a follow-up update
    unregister();
    return editor.getEditorState().read(() =>
      $getRoot().getChildren().map((n) => ($isHorizontalRuleNode(n) ? 'hr' : n.getTextContent())),
    );
  }

  it('turns "--- " typed on the last line into a divider with an empty line after it', async () => {
    expect(await typeShortcut('---', false)).toEqual(['hr', '']);
  });

  it('replaces the line in place when more blocks follow', async () => {
    expect(await typeShortcut('***', true)).toEqual(['hr', 'Next']);
  });

  it('leaves "-- " alone', async () => {
    expect(await typeShortcut('--', false)).toEqual(['-- ']);
  });
});
