import {
  $createTextNode,
  $getSelection,
  $isLineBreakNode,
  $isRangeSelection,
  $isTabNode,
  $isTextNode,
  COMMAND_PRIORITY_LOW,
  KEY_TAB_COMMAND,
  type LexicalEditor,
  type LexicalNode,
  type PointType,
  type RangeSelection,
} from 'lexical';
import { $isCodeNode, type CodeNode } from '@lexical/code';

/** One level of code indentation. Spaces look the same in every export; tab stops don't. */
export const CODE_INDENT = '  ';

const LEADING_INDENT = new RegExp(`^(?:\\t| {1,${CODE_INDENT.length}})`);

function $codeBlockOf(node: LexicalNode): CodeNode | null {
  let current: LexicalNode | null = node;
  while (current !== null && !$isCodeNode(current)) current = current.getParent();
  return current;
}

/** The code block holding the whole selection, or null. */
function $selectedCodeBlock(selection: RangeSelection): CodeNode | null {
  const code = $codeBlockOf(selection.anchor.getNode());
  return code && code.is($codeBlockOf(selection.focus.getNode())) ? code : null;
}

/** Which line of the code block a point is on, and whether it is at its very start. */
function $locatePoint(code: CodeNode, point: PointType): { line: number; atStart: boolean } {
  const children = code.getChildren();
  const node = point.getNode();
  const childIndex = node.is(code)
    ? point.offset
    : children.findIndex((child) => child.is(node) || child.isParentOf(node));
  const before = children.slice(0, childIndex);
  const previous = before[before.length - 1];
  return {
    line: before.filter($isLineBreakNode).length,
    atStart:
      (node.is(code) || point.offset === 0) &&
      (previous === undefined || $isLineBreakNode(previous)),
  };
}

/** The first node of every selected line that isn't empty. */
function $selectedLineStarts(code: CodeNode, selection: RangeSelection): LexicalNode[] {
  const [startPoint, endPoint] = selection.isBackward()
    ? [selection.focus, selection.anchor]
    : [selection.anchor, selection.focus];
  const start = $locatePoint(code, startPoint);
  const end = $locatePoint(code, endPoint);
  // A selection that stops right before a line has nothing of that line in it.
  const lastLine = end.atStart && end.line > start.line ? end.line - 1 : end.line;

  const starts: LexicalNode[] = [];
  let line = 0;
  let atLineStart = true;
  for (const child of code.getChildren()) {
    if ($isLineBreakNode(child)) {
      line += 1;
      atLineStart = true;
    } else {
      if (atLineStart && line >= start.line && line <= lastLine) starts.push(child);
      atLineStart = false;
    }
  }
  return starts;
}

/**
 * Indents code by one level: at the caret, or every selected line when there is
 * a selection. Returns whether the selection is inside one code block.
 */
export function $indentCode(selection: RangeSelection): boolean {
  const code = $selectedCodeBlock(selection);
  if (!code) return false;
  if (selection.isCollapsed()) {
    selection.insertText(CODE_INDENT);
  } else {
    $selectedLineStarts(code, selection).forEach((node) =>
      node.insertBefore($createTextNode(CODE_INDENT)),
    );
  }
  return true;
}

/** Removes one level of indentation from a line. Returns whether there was any. */
function $outdentLine(first: LexicalNode, selection: RangeSelection): boolean {
  if ($isTabNode(first)) {
    first.remove();
    return true;
  }
  if (!$isTextNode(first)) return false;
  const text = first.getTextContent();
  const removed = LEADING_INDENT.exec(text)?.[0].length ?? 0;
  if (removed === 0) return false;
  first.setTextContent(text.slice(removed));
  // Keep the caret on the same character.
  for (const point of [selection.anchor, selection.focus]) {
    if (point.key === first.getKey()) {
      point.set(point.key, Math.max(0, point.offset - removed), 'text');
    }
  }
  return true;
}

/** Outdents the caret's line or every selected line. Returns whether any line changed. */
export function $outdentCode(selection: RangeSelection): boolean {
  const code = $selectedCodeBlock(selection);
  if (!code) return false;
  return $selectedLineStarts(code, selection).filter((node) => $outdentLine(node, selection))
    .length > 0;
}

/**
 * Tab indents code and Shift+Tab outdents it. Outside code blocks, and for
 * Shift+Tab on code with no indentation left, the key keeps its browser
 * meaning, so the keyboard can always leave the editor.
 */
export function registerCodeIndentation(editor: LexicalEditor): () => void {
  return editor.registerCommand(
    KEY_TAB_COMMAND,
    (event) => {
      if (event.ctrlKey || event.metaKey || event.altKey || event.isComposing) return false;
      const selection = $getSelection();
      if (!$isRangeSelection(selection)) return false;
      const handled = event.shiftKey ? $outdentCode(selection) : $indentCode(selection);
      if (handled) event.preventDefault();
      return handled;
    },
    COMMAND_PRIORITY_LOW,
  );
}
