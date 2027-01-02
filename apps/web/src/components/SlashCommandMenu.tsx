import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { InputDialog } from './InputDialog';
import {
  $getSelection,
  $isRangeSelection,
  $isTextNode,
  $createParagraphNode,
  type ElementNode,
  type LexicalEditor,
  COMMAND_PRIORITY_LOW,
  KEY_ARROW_DOWN_COMMAND,
  KEY_ARROW_UP_COMMAND,
  KEY_ENTER_COMMAND,
  KEY_ESCAPE_COMMAND,
} from 'lexical';
import {
  $createHeadingNode,
  $createQuoteNode,
} from '@lexical/rich-text';
import {
  INSERT_ORDERED_LIST_COMMAND,
  INSERT_UNORDERED_LIST_COMMAND,
} from '@lexical/list';
import { $setBlocksType } from '@lexical/selection';
import { $insertNodeToNearestRoot } from '@lexical/utils';
import { $createCodeNode } from '@lexical/code';
import { $createHorizontalRuleNode } from '@lexical/react/LexicalHorizontalRuleNode';
import { $createTemplateVariableNode } from '../nodes/TemplateVariableNode';
import { INSERT_TABLE_COMMAND } from '@lexical/table';
import { $createPageBreakNode } from '../nodes/PageBreakNode';
import { filterSlashCommands } from '../lib/slashCommands';
import type { SlashCommand } from '../interfaces';

/**
 * Turns the block holding the caret into another type, keeping its text. Only
 * that block changes: inside a list or a table cell the rest stays as it is.
 */
function $convertBlock(createBlock: () => ElementNode): void {
  const selection = $getSelection();
  if ($isRangeSelection(selection)) $setBlocksType(selection, createBlock);
}

/** Deletes the typed command, from its slash up to the caret, and nothing else. */
function $removeSlashText(): void {
  const selection = $getSelection();
  if (!$isRangeSelection(selection) || !selection.isCollapsed()) return;
  const { anchor } = selection;
  const node = anchor.getNode();
  if (!$isTextNode(node)) return;
  const slashIndex = node.getTextContent().slice(0, anchor.offset).lastIndexOf('/');
  if (slashIndex === -1) return;
  anchor.set(node.getKey(), slashIndex, 'text');
  selection.removeText();
}

// `execute` runs inside an editor update, after the typed command is removed.
const COMMANDS: SlashCommand[] = [
  {
    id: 'h1',
    label: 'Heading 1',
    description: 'Large section heading',
    icon: 'H1',
    shortcut: '#',
    keywords: ['title'],
    execute: () => $convertBlock(() => $createHeadingNode('h1')),
  },
  {
    id: 'h2',
    label: 'Heading 2',
    description: 'Medium section heading',
    icon: 'H2',
    shortcut: '##',
    keywords: ['subtitle'],
    execute: () => $convertBlock(() => $createHeadingNode('h2')),
  },
  {
    id: 'h3',
    label: 'Heading 3',
    description: 'Small section heading',
    icon: 'H3',
    shortcut: '###',
    keywords: ['subheading'],
    execute: () => $convertBlock(() => $createHeadingNode('h3')),
  },
  {
    id: 'paragraph',
    label: 'Paragraph',
    description: 'Plain text block',
    icon: '¶',
    keywords: ['text', 'plain text', 'normal', 'body'],
    execute: () => $convertBlock(() => $createParagraphNode()),
  },
  {
    id: 'bullet',
    label: 'Bullet List',
    description: 'Unordered list',
    icon: '•',
    shortcut: '-',
    keywords: ['unordered list', 'ul'],
    execute: (editor) => {
      editor.dispatchCommand(INSERT_UNORDERED_LIST_COMMAND, undefined);
    },
  },
  {
    id: 'numbered',
    label: 'Numbered List',
    description: 'Ordered list',
    icon: '1.',
    shortcut: '1.',
    keywords: ['ordered list', 'ol'],
    execute: (editor) => {
      editor.dispatchCommand(INSERT_ORDERED_LIST_COMMAND, undefined);
    },
  },
  {
    id: 'quote',
    label: 'Quote',
    description: 'Block quotation',
    icon: '"',
    shortcut: '>',
    keywords: ['blockquote', 'citation'],
    execute: () => $convertBlock(() => $createQuoteNode()),
  },
  {
    id: 'code',
    label: 'Code Block',
    description: 'Monospace code block',
    icon: '</>',
    shortcut: '```',
    keywords: ['pre', 'snippet', 'monospace'],
    execute: () => $convertBlock(() => $createCodeNode()),
  },
  {
    id: 'table',
    label: 'Table',
    description: 'Insert a table',
    icon: '⊞',
    keywords: ['grid'],
    execute: (editor) => {
      editor.dispatchCommand(INSERT_TABLE_COMMAND, {
        rows: '3',
        columns: '3',
        includeHeaders: { rows: true, columns: false },
      });
    },
  },
  {
    id: 'divider',
    label: 'Divider',
    description: 'Horizontal rule',
    icon: '—',
    shortcut: '---',
    keywords: ['hr', 'horizontal rule', 'rule', 'line', 'separator'],
    execute: (editor) => {
      editor.update(() => {
        const hr = $createHorizontalRuleNode();
        $insertNodeToNearestRoot(hr);
      });
    },
  },
  {
    id: 'page-break',
    label: 'Page Break',
    description: 'Force a new page in PDF export',
    icon: '⌧',
    keywords: ['new page'],
    execute: (editor) => {
      editor.update(() => {
        const node = $createPageBreakNode();
        $insertNodeToNearestRoot(node);
        const paragraph = $createParagraphNode();
        node.insertAfter(paragraph);
        paragraph.select();
      });
    },
  },
  {
    id: 'template-variable',
    label: 'Template Variable',
    description: 'Insert {{variable}} placeholder',
    icon: '{{}}',
    shortcut: '{{}}',
    keywords: ['placeholder', 'field'],
    execute: () => { /* handled by SlashCommandMenu with InputDialog */ },
  },
];

interface SlashCommandMenuProps {
  editor: LexicalEditor;
  query: string;
  anchorRect: DOMRect;
  onClose: () => void;
}

export function SlashCommandMenu({
  editor,
  query,
  anchorRect,
  onClose,
}: SlashCommandMenuProps) {
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [varDialogOpen, setVarDialogOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  const filtered = useMemo(() => filterSlashCommands(COMMANDS, query), [query]);

  const executeCommand = useCallback(
    (cmd: SlashCommand) => {
      if (cmd.id === 'template-variable') {
        // The typed command stays until the dialog closes: removing it now would
        // make the editor close this menu, and the dialog with it.
        setVarDialogOpen(true);
        return;
      }

      // One update for both steps. Enter already runs inside an update, where a
      // separate one would be queued until after the command moved the caret.
      editor.update(() => {
        $removeSlashText();
        cmd.execute(editor);
      });
      onClose();
    },
    [editor, onClose],
  );

  // Keyboard navigation. When nothing matches the menu renders nothing, so it
  // must not intercept keys either — otherwise arrows/Escape silently stop
  // working in the editor (e.g. after typing "/usr").
  useEffect(() => {
    if (filtered.length === 0) return;
    const removeDown = editor.registerCommand(
      KEY_ARROW_DOWN_COMMAND,
      (event) => {
        // Keep the caret where it is while navigating the menu.
        event?.preventDefault();
        setSelectedIndex((i) => (i + 1) % filtered.length);
        return true;
      },
      COMMAND_PRIORITY_LOW,
    );
    const removeUp = editor.registerCommand(
      KEY_ARROW_UP_COMMAND,
      (event) => {
        event?.preventDefault();
        setSelectedIndex((i) => (i - 1 + filtered.length) % filtered.length);
        return true;
      },
      COMMAND_PRIORITY_LOW,
    );
    const removeEnter = editor.registerCommand(
      KEY_ENTER_COMMAND,
      (event) => {
        if (filtered[selectedIndex]) {
          // Otherwise the browser also inserts a new line.
          event?.preventDefault();
          executeCommand(filtered[selectedIndex]);
          return true;
        }
        return false;
      },
      COMMAND_PRIORITY_LOW,
    );
    const removeEsc = editor.registerCommand(
      KEY_ESCAPE_COMMAND,
      () => {
        onClose();
        return true;
      },
      COMMAND_PRIORITY_LOW,
    );

    return () => {
      removeDown();
      removeUp();
      removeEnter();
      removeEsc();
    };
  }, [editor, filtered, selectedIndex, executeCommand, onClose]);

  // Close on any page scroll (capture catches non-bubbling scroll on overflow
  // containers), but not when the menu's own list scrolls — that happens when
  // the user wheels through it or keyboard navigation reveals an item.
  useEffect(() => {
    const handleScroll = (e: Event) => {
      if (e.target instanceof Node && menuRef.current?.contains(e.target)) return;
      onClose();
    };
    document.addEventListener('scroll', handleScroll, { capture: true });
    return () => document.removeEventListener('scroll', handleScroll, { capture: true });
  }, [onClose]);

  // Keep the keyboard-selected item visible inside the scrollable menu.
  useEffect(() => {
    const item = menuRef.current?.children[selectedIndex];
    if (item instanceof HTMLElement) item.scrollIntoView({ block: 'nearest' });
  }, [selectedIndex, filtered]);

  // Reset selection when query changes
  useEffect(() => {
    setSelectedIndex(0);
  }, [query]);

  if (varDialogOpen) {
    return (
      <InputDialog
        title="Template variable"
        placeholder="variable_name"
        confirmLabel="Insert"
        onConfirm={(varName) => {
          editor.update(() => {
            $removeSlashText();
            const selection = $getSelection();
            if (!$isRangeSelection(selection)) return;
            selection.insertNodes([$createTemplateVariableNode(varName)]);
          });
          onClose();
        }}
        onCancel={() => {
          editor.update($removeSlashText);
          onClose();
        }}
      />
    );
  }

  if (filtered.length === 0) return null;

  const top = anchorRect.bottom + 4;
  const left = Math.min(anchorRect.left, window.innerWidth - 300);

  return (
    <div
      ref={menuRef}
      className="slash-menu"
      style={{ top, left, position: 'fixed' }}
    >
      {filtered.map((cmd, index) => (
        <button
          key={cmd.id}
          type="button"
          className={`slash-menu-item w-full text-left ${index === selectedIndex ? 'selected' : ''}`}
          onMouseEnter={() => setSelectedIndex(index)}
          onMouseDown={(e) => {
            e.preventDefault();
            executeCommand(cmd);
          }}
        >
          <span className="slash-menu-item-icon">{cmd.icon}</span>
          <span className="flex-1 min-w-0">
            <span className="font-medium">{cmd.label}</span>
            <span className="block text-xs text-notion-muted">{cmd.description}</span>
          </span>
          {cmd.shortcut && (
            <kbd className="ml-3 flex-shrink-0 text-[10px] font-mono text-notion-muted dark:text-[#9aa0a6] bg-[#f1f3f4] dark:bg-[#3c4043] px-1.5 py-0.5 rounded border border-[#dadce0] dark:border-[#5f6368]">
              {cmd.shortcut}
            </kbd>
          )}
        </button>
      ))}
    </div>
  );
}
