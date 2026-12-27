import {
  $getSelection,
  $isRangeSelection,
  COMMAND_PRIORITY_LOW,
  KEY_TAB_COMMAND,
  type LexicalEditor,
  type LexicalNode,
  type RangeSelection,
} from 'lexical';
import { $isListItemNode, $isListNode, type ListItemNode } from '@lexical/list';

/** Deepest indent a list item can get: five levels, which is what Word export writes. */
export const MAX_LIST_INDENT = 4;

function $nearestListItem(node: LexicalNode): ListItemNode | null {
  let current: LexicalNode | null = node;
  while (current !== null && !$isListItemNode(current)) current = current.getParent();
  return current;
}

/**
 * The list items the selection touches, in document order. Lexical nests a
 * list inside a list item of its own; that wrapper has no text and isn't an
 * item the reader can see, so it is left out.
 */
function $selectedListItems(selection: RangeSelection): ListItemNode[] {
  const items = new Map<string, ListItemNode>();
  for (const node of selection.getNodes()) {
    const item = $nearestListItem(node);
    if (item && !$isListNode(item.getFirstChild())) items.set(item.getKey(), item);
  }
  return [...items.values()];
}

/**
 * Indents the selected list items by one level.
 *
 * An item can only go under one that comes before it, so the first item of a
 * list stays put: skipping a level would leave a list with no parent item,
 * which Markdown reads as a code block. A selection moves as a whole or not at
 * all, so its shape is kept.
 *
 * Returns whether the selection is in a list, not whether anything moved.
 */
export function $indentListItems(selection: RangeSelection): boolean {
  const items = $selectedListItems(selection);
  const first = items[0];
  if (!first) return false;
  const canIndent =
    first.getPreviousSibling() !== null &&
    items.every((item) => item.getIndent() < MAX_LIST_INDENT);
  if (canIndent) items.forEach((item) => item.setIndent(item.getIndent() + 1));
  return true;
}

/** Outdents the selected list items by one level. Returns whether any moved. */
export function $outdentListItems(selection: RangeSelection): boolean {
  const nested = $selectedListItems(selection).filter((item) => item.getIndent() > 0);
  nested.forEach((item) => item.setIndent(item.getIndent() - 1));
  return nested.length > 0;
}

/**
 * Tab indents list items and Shift+Tab outdents them. Everywhere else, and for
 * Shift+Tab on a top-level item, the key keeps its browser meaning, so the
 * keyboard can always leave the editor. In a table, Lexical's own handler runs
 * first and Tab moves to the next cell.
 */
export function registerListIndentation(editor: LexicalEditor): () => void {
  return editor.registerCommand(
    KEY_TAB_COMMAND,
    (event) => {
      if (event.ctrlKey || event.metaKey || event.altKey || event.isComposing) return false;
      const selection = $getSelection();
      if (!$isRangeSelection(selection)) return false;
      const handled = event.shiftKey ? $outdentListItems(selection) : $indentListItems(selection);
      if (handled) event.preventDefault();
      return handled;
    },
    COMMAND_PRIORITY_LOW,
  );
}
