import { describe, it, expect } from 'vitest';
import { createEditor, $getRoot, $createParagraphNode, $createTextNode } from 'lexical';
import { $convertToMarkdownString, TRANSFORMERS } from '@lexical/markdown';
import { $generateHtmlFromNodes } from '@lexical/html';
import { EDITOR_NODES, EDITOR_THEME } from '../constants/editor';
import { $createTemplateVariableNode, $isTemplateVariableNode } from './TemplateVariableNode';

function editorWithVariable() {
  const editor = createEditor({
    namespace: 'HawkDoc',
    nodes: EDITOR_NODES,
    theme: EDITOR_THEME,
    onError: (error: Error) => { throw error; },
  });
  editor.update(() => {
    const paragraph = $createParagraphNode();
    paragraph.append($createTextNode('Hello '), $createTemplateVariableNode('customer_name'));
    $getRoot().append(paragraph);
  }, { discrete: true });
  return editor;
}

describe('TemplateVariableNode', () => {
  it('survives the round trip autosave and the exporters depend on', () => {
    const editor = editorWithVariable();

    // Every save and export starts here; a throwing exportJSON loses the
    // document rather than the variable.
    const saved = JSON.stringify(editor.getEditorState().toJSON());
    expect(saved).toContain('customer_name');

    const reopened = editorWithVariable();
    reopened.setEditorState(reopened.parseEditorState(saved));
    reopened.getEditorState().read(() => {
      const [paragraph] = $getRoot().getChildren();
      const variable = (paragraph as ReturnType<typeof $createParagraphNode>).getChildren()[1];
      expect($isTemplateVariableNode(variable)).toBe(true);
      expect(variable && $isTemplateVariableNode(variable) ? variable.getVariableName() : null)
        .toBe('customer_name');
    });
  });

  it('keeps the placeholder in the text Lexical reads for copy and word count', () => {
    const text = editorWithVariable().getEditorState().read(() => $getRoot().getTextContent());
    expect(text).toBe('Hello {{customer_name}}');
  });

  it('keeps the placeholder in generated HTML', () => {
    const editor = editorWithVariable();
    const html = editor.getEditorState().read(() => $generateHtmlFromNodes(editor));
    expect(html).toContain('<span class="template-variable">{{customer_name}}</span>');
  });

  it('keeps the placeholder in Markdown export', () => {
    const md = editorWithVariable().getEditorState()
      .read(() => $convertToMarkdownString(TRANSFORMERS));
    expect(md).toBe('Hello {{customer_name}}');
  });
});
