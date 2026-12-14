import { $isTextNode, type RangeSelection } from 'lexical';
import { $createTemplateVariableNode } from '../nodes/TemplateVariableNode';

/** A complete `{{name}}` that ends exactly where the text being checked ends */
const TEMPLATE_VAR_AT_END = /\{\{([a-zA-Z_][a-zA-Z0-9_]*)\}\}$/;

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
