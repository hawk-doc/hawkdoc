import { describe, it, expect } from 'vitest';
import {
  createEditor,
  $createLineBreakNode,
  $createParagraphNode,
  $createTextNode,
  $getRoot,
  type LexicalNode,
  type TextFormatType,
} from 'lexical';
import { $createCodeNode } from '@lexical/code';
import { $createLinkNode } from '@lexical/link';
import { $createListItemNode, $createListNode } from '@lexical/list';
import { $createHorizontalRuleNode } from '@lexical/react/LexicalHorizontalRuleNode';
import { $createHeadingNode, $createQuoteNode } from '@lexical/rich-text';
import { $createTableNodeWithDimensions } from '@lexical/table';
import { EDITOR_NODES, EDITOR_THEME } from '../constants/editor';
import { $createImageNode } from '../nodes/ImageNode';
import { $createPageBreakNode } from '../nodes/PageBreakNode';
import { $createTemplateVariableNode } from '../nodes/TemplateVariableNode';
import { $exportHtmlBody } from './htmlExport';

function exportBody(build: () => LexicalNode[]): string {
  const editor = createEditor({
    nodes: EDITOR_NODES,
    theme: EDITOR_THEME,
    onError: (error: Error) => { throw error; },
  });
  editor.update(() => { $getRoot().append(...build()); }, { discrete: true });
  return editor.getEditorState().read(() => $exportHtmlBody(editor));
}

function formatted(text: string, ...formats: TextFormatType[]) {
  const node = $createTextNode(text);
  formats.forEach((format) => node.toggleFormat(format));
  return node;
}

describe('$exportHtmlBody', () => {
  it('writes text formats as semantic tags, without wrappers or classes', () => {
    const inline = (...formats: TextFormatType[]) =>
      exportBody(() => [$createParagraphNode().append(formatted('x', ...formats))]);
    expect(inline()).toBe('<p>x</p>');
    expect(inline('bold')).toBe('<p><strong>x</strong></p>');
    expect(inline('italic')).toBe('<p><em>x</em></p>');
    expect(inline('underline')).toBe('<p><u>x</u></p>');
    expect(inline('strikethrough')).toBe('<p><s>x</s></p>');
    expect(inline('code')).toBe('<p><code>x</code></p>');
  });

  it('keeps every format of text that has several', () => {
    const html = exportBody(() => [
      $createParagraphNode().append(formatted('x', 'bold', 'italic', 'underline', 'strikethrough')),
    ]);
    const { body } = new DOMParser().parseFromString(html, 'text/html');
    for (const tag of ['strong', 'em', 'u', 's']) {
      expect(body.querySelector(tag)?.textContent, tag).toBe('x');
    }
    expect(body.querySelector('b, i, [class]')).toBeNull();
  });

  it('keeps the colors, sizes and alignment the user picked', () => {
    const html = exportBody(() => {
      const paragraph = $createParagraphNode().append(formatted('x').setStyle('color: red; font-size: 20px'));
      paragraph.setFormat('center');
      return [paragraph];
    });
    expect(html).toBe('<p style="text-align: center;"><span style="color: red; font-size: 20px;">x</span></p>');
  });

  it('keeps headings, quotes, links, lists and code blocks', () => {
    const html = exportBody(() => [
      $createHeadingNode('h2').append(formatted('Title')),
      $createQuoteNode().append(formatted('a'), $createLineBreakNode(), formatted('b')),
      $createParagraphNode().append($createLinkNode('https://x.test/').append(formatted('link'))),
      $createListNode('number', 3).append($createListItemNode().append(formatted('three'))),
      $createCodeNode('js').append(formatted('if (a < b)'), $createLineBreakNode(), formatted('  c()')),
    ]);
    expect(html).toBe(
      '<h2>Title</h2><blockquote>a<br>b</blockquote><p><a href="https://x.test/">link</a></p>'
      + '<ol start="3"><li value="3">three</li></ol>'
      + '<pre data-language="js">if (a &lt; b)<br>  c()</pre>',
    );
  });

  it('keeps images, dividers, page breaks and template variables without editor wrappers', () => {
    const html = exportBody(() => [
      $createImageNode('https://x.test/a.png', 'Chart'),
      $createHorizontalRuleNode(),
      $createPageBreakNode(),
      $createParagraphNode().append(formatted('Dear '), $createTemplateVariableNode('name')),
    ]);
    expect(html).toBe(
      '<img src="https://x.test/a.png" alt="Chart"><hr><hr data-page-break="">'
      + '<p>Dear <span class="template-variable">{{name}}</span></p>',
    );
  });

  it('leaves table styling to the stylesheet', () => {
    const { body } = new DOMParser().parseFromString(
      exportBody(() => [$createTableNodeWithDimensions(2, 2, true)]),
      'text/html',
    );
    expect(body.querySelectorAll('th')).toHaveLength(3);
    expect(body.querySelectorAll('td')).toHaveLength(1);
    expect(body.querySelector('[style], [class]')).toBeNull();
  });
});
