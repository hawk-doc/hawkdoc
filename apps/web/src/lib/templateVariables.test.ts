import { describe, expect, it } from 'vitest';
import {
  $createParagraphNode,
  $createTextNode,
  $getRoot,
  $getSelection,
  $isRangeSelection,
  createEditor,
  type TextNode,
} from 'lexical';
import { TemplateVariableNode, $isTemplateVariableNode } from '../nodes/TemplateVariableNode';
import { $replaceTemplateVariableBeforeCaret, templateVariableEndingAt } from './templateVariables';

/** Puts `text` in one paragraph, the caret at `caret`, and runs the conversion */
function convert(text: string, caret: number) {
  const editor = createEditor({ nodes: [TemplateVariableNode], onError: (e) => { throw e; } });
  let replaced = false;
  editor.update(() => {
    const textNode: TextNode = $createTextNode(text);
    $getRoot().append($createParagraphNode().append(textNode));
    textNode.select(caret, caret);
    const selection = $getSelection();
    if ($isRangeSelection(selection)) replaced = $replaceTemplateVariableBeforeCaret(selection);
  }, { discrete: true });

  return editor.getEditorState().read(() => {
    const paragraph = $getRoot().getFirstChildOrThrow<ReturnType<typeof $createParagraphNode>>();
    const children = paragraph.getChildren().map((child) =>
      $isTemplateVariableNode(child) ? `[${child.getVariableName()}]` : child.getTextContent(),
    );
    const selection = $getSelection();
    let caretAfter: string | null = null;
    if ($isRangeSelection(selection)) {
      const anchor = selection.anchor;
      const anchorNode = anchor.getNode();
      caretAfter = anchor.type === 'text'
        ? `text:${anchorNode.getTextContent().slice(0, anchor.offset)}|`
        : `element:${anchor.offset}`;
    }
    return { replaced, children, caretAfter };
  });
}

describe('templateVariableEndingAt', () => {
  it('reads only a placeholder closed at the end', () => {
    expect(templateVariableEndingAt('Hi {{name}}')).toBe('name');
    expect(templateVariableEndingAt('Hi {{name}} ')).toBeNull();
    expect(templateVariableEndingAt('Hi {{name')).toBeNull();
    expect(templateVariableEndingAt('{{1bad}}')).toBeNull();
  });
});

describe('$replaceTemplateVariableBeforeCaret', () => {
  it('converts the placeholder just typed at the end of the text', () => {
    const result = convert('Dear {{name}}', 13);
    expect(result.replaced).toBe(true);
    expect(result.children).toEqual(['Dear ', '[name]']);
  });

  it('converts the occurrence before the caret, not a later one with the same name', () => {
    // A raw placeholder further along (pasted or imported) must stay put, and
    // the one the user just typed must become the chip.
    const result = convert('Hi {{name}}, from {{name}}', 11);
    expect(result.replaced).toBe(true);
    expect(result.children).toEqual(['Hi ', '[name]', ', from {{name}}']);
    expect(result.caretAfter).toBe('text:|');
  });

  it('converts a placeholder that starts the text node', () => {
    const result = convert('{{a}} rest', 5);
    expect(result.children).toEqual(['[a]', ' rest']);
  });

  it('leaves text alone when the caret is not right after a closed placeholder', () => {
    const result = convert('{{a}} rest', 7);
    expect(result.replaced).toBe(false);
    expect(result.children).toEqual(['{{a}} rest']);
  });
});
