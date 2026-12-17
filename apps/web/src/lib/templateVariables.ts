import { $isCodeNode } from '@lexical/code';
import {
  $getNodeByKey,
  $getSelection,
  $isRangeSelection,
  $isTextNode,
  type LexicalEditor,
  type NodeKey,
  type RangeSelection,
  type TextNode,
} from 'lexical';
import { $createTemplateVariableNode } from '../nodes/TemplateVariableNode';

/** A complete `{{name}}` that ends exactly where the text being checked ends */
const TEMPLATE_VAR_AT_END = /\{\{([a-zA-Z_][a-zA-Z0-9_]*)\}\}$/;

/** Every complete `{{name}}` in a piece of text */
const TEMPLATE_VAR_ANYWHERE = /\{\{([a-zA-Z_][a-zA-Z0-9_]*)\}\}/g;

/** The variable name the user has just closed off before the caret, if any */
export function templateVariableEndingAt(textBefore: string): string | null {
  return TEMPLATE_VAR_AT_END.exec(textBefore)?.[1] ?? null;
}

/**
 * Turns the `{{name}}` that ends at the caret into a TemplateVariableNode and
 * puts the caret just after the chip. Only the occurrence the user has just
 * typed is touched: the same placeholder elsewhere in the text node (pasted,
 * imported, or further along the line) is left as it is.
 *
 * Returns whether a variable was inserted.
 */
export function $replaceTemplateVariableBeforeCaret(selection: RangeSelection): boolean {
  if (!selection.isCollapsed()) return false;
  const node = selection.anchor.getNode();
  if (!$isTextNode(node)) return false;

  const end = selection.anchor.offset;
  const name = templateVariableEndingAt(node.getTextContent().slice(0, end));
  if (name === null) return false;

  const start = end - (name.length + 4);
  // splitText leaves out a zero-length leading part, so the placeholder is the
  // first part when it starts the node and the second otherwise.
  const parts = node.splitText(start, end);
  const placeholder = parts[start === 0 ? 0 : 1];
  const variable = $createTemplateVariableNode(name);
  placeholder.replace(variable);
  variable.selectNext(0, 0);
  return true;
}

/**
 * Whether a text node may hold template variables: plain, editable text only.
 * Code blocks, inline code and token/segmented text keep `{{name}}` literal.
 */
function canHoldTemplateVariables(node: TextNode): boolean {
  return (
    node.getType() === 'text' &&
    node.isSimpleText() &&
    !node.hasFormat('code') &&
    !$isCodeNode(node.getParent())
  );
}

/**
 * Turns every complete `{{name}}` in a text node into a TemplateVariableNode.
 * Used for text that arrives in one go (paste), where there is no caret
 * position to anchor the conversion to. If the caret sat at the end of a
 * converted placeholder it is moved to just after the chip.
 *
 * Returns how many variables were inserted.
 */
export function $replaceTemplateVariablesInTextNode(node: TextNode): number {
  if (!node.isAttached() || !canHoldTemplateVariables(node)) return 0;

  const text = node.getTextContent();
  const matches = [...text.matchAll(TEMPLATE_VAR_ANYWHERE)];
  if (matches.length === 0) return 0;

  // Split at every match boundary, then walk the parts from the end so the
  // offsets of the earlier parts stay valid.
  const offsets: number[] = [];
  for (const match of matches) {
    const start = match.index ?? 0;
    offsets.push(start, start + match[0].length);
  }
  const parts = node.splitText(...offsets);
  let converted = 0;
  for (const part of parts) {
    const name = /^\{\{([a-zA-Z_][a-zA-Z0-9_]*)\}\}$/.exec(part.getTextContent())?.[1];
    if (name === undefined) continue;

    const selection = $getSelection();
    const caretInside =
      $isRangeSelection(selection) &&
      selection.isCollapsed() &&
      selection.anchor.key === part.getKey();
    const variable = $createTemplateVariableNode(name);
    part.replace(variable);
    if (caretInside) variable.selectNext(0, 0);
    converted += 1;
  }
  return converted;
}

/**
 * Converts the placeholders in each of the given text nodes (e.g. the dirty
 * leaves of a paste). Keys that no longer resolve to a text node are skipped.
 */
export function $replaceTemplateVariablesInNodes(keys: Iterable<NodeKey>): number {
  let converted = 0;
  for (const key of keys) {
    const node = $getNodeByKey(key);
    if ($isTextNode(node)) converted += $replaceTemplateVariablesInTextNode(node);
  }
  return converted;
}

/**
 * After every paste, converts the complete `{{name}}` placeholders in the
 * pasted text nodes. Returns the unregister function.
 */
export function registerPastedTemplateVariables(editor: LexicalEditor): () => void {
  return editor.registerUpdateListener(({ tags, dirtyLeaves }) => {
    if (!tags.has('paste') || dirtyLeaves.size === 0) return;
    const keys = [...dirtyLeaves];
    editor.update(() => {
      $replaceTemplateVariablesInNodes(keys);
    });
  });
}
