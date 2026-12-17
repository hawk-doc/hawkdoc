import { describe, expect, it } from 'vitest';
import {
  $createParagraphNode,
  $createTextNode,
  $getRoot,
  $getSelection,
  $isRangeSelection,
  $isTextNode,
  createEditor,
  type ParagraphNode,
  type TextNode,
} from 'lexical';
import { $createCodeNode, CodeNode } from '@lexical/code';
import { TemplateVariableNode, $isTemplateVariableNode } from '../nodes/TemplateVariableNode';
import {
  $replaceTemplateVariableBeforeCaret,
  $replaceTemplateVariablesInNodes,
  registerPastedTemplateVariables,
  templateVariableEndingAt,
} from './templateVariables';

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

/** Builds one paragraph (or code block), puts the caret at the end, converts every placeholder */
function convertAll(
  build: () => TextNode,
  { codeBlock = false }: { codeBlock?: boolean } = {},
) {
  const editor = createEditor({
    nodes: [TemplateVariableNode, CodeNode],
    onError: (e) => { throw e; },
  });
  let converted = 0;
  editor.update(() => {
    const textNode = build();
    const parent = codeBlock ? $createCodeNode() : $createParagraphNode();
    $getRoot().append(parent.append(textNode));
    const end = textNode.getTextContentSize();
    textNode.select(end, end);
    converted = $replaceTemplateVariablesInNodes([textNode.getKey()]);
  }, { discrete: true });

  return editor.getEditorState().read(() => {
    const parent = $getRoot().getFirstChildOrThrow<ParagraphNode>();
    const children = parent.getChildren().map((child) =>
      $isTemplateVariableNode(child) ? `[${child.getVariableName()}]` : child.getTextContent(),
    );
    const selection = $getSelection();
    let caretAfter: string | null = null;
    if ($isRangeSelection(selection)) {
      const anchor = selection.anchor;
      caretAfter = anchor.type === 'text'
        ? `text:${anchor.getNode().getTextContent().slice(0, anchor.offset)}|`
        : `element:${anchor.offset}`;
    }
    return { converted, children, caretAfter };
  });
}

describe('$replaceTemplateVariablesInNodes', () => {
  it('converts every complete placeholder in the text, not just the last', () => {
    const result = convertAll(() => $createTextNode('Dear {{name}}, your {{plan}} renews {{date}}.'));
    expect(result.converted).toBe(3);
    expect(result.children).toEqual(['Dear ', '[name]', ', your ', '[plan]', ' renews ', '[date]', '.']);
  });

  it('converts placeholders at the start and end and keeps the caret after the last chip', () => {
    const result = convertAll(() => $createTextNode('{{a}} and {{b}}'));
    expect(result.children).toEqual(['[a]', ' and ', '[b]']);
    expect(result.caretAfter).toBe('element:3');
  });

  it('converts adjacent placeholders', () => {
    const result = convertAll(() => $createTextNode('{{first}}{{last}}'));
    expect(result.children).toEqual(['[first]', '[last]']);
  });

  it('leaves incomplete or invalid placeholders as text', () => {
    const result = convertAll(() => $createTextNode('{{a} {{1x}} {{ b }} {x}'));
    expect(result.converted).toBe(0);
    expect(result.children).toEqual(['{{a} {{1x}} {{ b }} {x}']);
  });

  it('keeps the caret in the trailing text', () => {
    const result = convertAll(() => $createTextNode('Hi {{name}}!'));
    expect(result.children).toEqual(['Hi ', '[name]', '!']);
    expect(result.caretAfter).toBe('text:!|');
  });

  it('keeps the formatting of the surrounding text', () => {
    let formats: boolean[] = [];
    const editor = createEditor({ nodes: [TemplateVariableNode], onError: (e) => { throw e; } });
    editor.update(() => {
      const textNode = $createTextNode('a {{x}} b').toggleFormat('bold');
      $getRoot().append($createParagraphNode().append(textNode));
      $replaceTemplateVariablesInNodes([textNode.getKey()]);
    }, { discrete: true });
    editor.getEditorState().read(() => {
      formats = $getRoot().getFirstChildOrThrow<ParagraphNode>().getChildren()
        .filter($isTextNode).map((t) => t.hasFormat('bold'));
    });
    expect(formats).toEqual([true, true]);
  });

  it('leaves inline code literal', () => {
    const result = convertAll(() => $createTextNode('use {{name}} here').toggleFormat('code'));
    expect(result.converted).toBe(0);
    expect(result.children).toEqual(['use {{name}} here']);
  });

  it('leaves code blocks literal', () => {
    const result = convertAll(() => $createTextNode('render("{{name}}")'), { codeBlock: true });
    expect(result.converted).toBe(0);
  });

  it('skips keys that no longer resolve to a text node', () => {
    const editor = createEditor({ nodes: [TemplateVariableNode], onError: (e) => { throw e; } });
    let converted = -1;
    editor.update(() => {
      const paragraph = $createParagraphNode();
      $getRoot().append(paragraph);
      converted = $replaceTemplateVariablesInNodes(['missing-key', paragraph.getKey()]);
    }, { discrete: true });
    expect(converted).toBe(0);
  });
});

describe('registerPastedTemplateVariables', () => {
  function setup() {
    const editor = createEditor({ nodes: [TemplateVariableNode], onError: (e) => { throw e; } });
    const unregister = registerPastedTemplateVariables(editor);
    editor.update(() => {
      $getRoot().append($createParagraphNode());
    }, { discrete: true });
    const children = () => editor.getEditorState().read(() =>
      $getRoot().getFirstChildOrThrow<ParagraphNode>().getChildren().map((child) =>
        $isTemplateVariableNode(child) ? `[${child.getVariableName()}]` : child.getTextContent(),
      ),
    );
    const append = (text: string, tag?: string) => editor.update(() => {
      $getRoot().getFirstChildOrThrow<ParagraphNode>().append($createTextNode(text));
    }, { discrete: true, tag });
    return { editor, unregister, children, append };
  }

  it('converts placeholders in pasted text', async () => {
    const { children, append } = setup();
    append('{{a}} and {{b}} ok', 'paste');
    await Promise.resolve();
    expect(children()).toEqual(['[a]', ' and ', '[b]', ' ok']);
  });

  it('ignores updates that are not pastes', async () => {
    const { children, append } = setup();
    append('{{a}} and {{b}} ok');
    await Promise.resolve();
    expect(children()).toEqual(['{{a}} and {{b}} ok']);
  });

  it('stops converting once unregistered', async () => {
    const { children, append, unregister } = setup();
    unregister();
    append('{{a}}', 'paste');
    await Promise.resolve();
    expect(children()).toEqual(['{{a}}']);
  });
});
