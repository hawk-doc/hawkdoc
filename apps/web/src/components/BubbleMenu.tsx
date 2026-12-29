import { useCallback, useEffect, useRef, useState, type MouseEvent as ReactMouseEvent } from 'react';
import { createPortal } from 'react-dom';
import { InputDialog } from './InputDialog';
import {
  $getSelection,
  $isRangeSelection,
  FORMAT_TEXT_COMMAND,
  type LexicalEditor,
} from 'lexical';
import { TOGGLE_LINK_COMMAND } from '@lexical/link';
import { Bold, Italic, Underline, Strikethrough, Code2, Link } from 'lucide-react';
import { $readSelectionFormat, sameFormat, EMPTY_FORMAT } from '../lib/selectionFormat';
import { hintFor, SHORTCUTS } from '../lib/shortcuts';
import { completeLinkUrl } from '../lib/linkUrl';

interface Point {
  top: number;
  left: number;
}

interface BubbleMenuProps {
  editor: LexicalEditor;
}

/**
 * Handlers that run `action` once per activation. Pointers run it on
 * mousedown (preventDefault keeps the editor's text selection); the keyboard
 * (Enter/Space on a focused button) fires no mousedown, only a click whose
 * `detail` (click count) is 0, so that click runs it instead.
 */
function activation(action: () => void) {
  return {
    onMouseDown: (e: ReactMouseEvent) => {
      e.preventDefault();
      action();
    },
    onClick: (e: ReactMouseEvent) => {
      if (e.detail === 0) action();
    },
  };
}

export function BubbleMenu({ editor }: BubbleMenuProps) {
  const [pos, setPos] = useState<Point | null>(null);
  const [format, setFormat] = useState(EMPTY_FORMAT);
  const ref = useRef<HTMLDivElement>(null);
  const [linkDialogOpen, setLinkDialogOpen] = useState(false);

  useEffect(() => {
    // Reads the current selection and places the menu above it. It runs on
    // every editor update and again on scroll/resize, because the menu is
    // `position: fixed` and would otherwise stay put while the text moves.
    const reposition = () => {
      editor.getEditorState().read(() => {
        const selection = $getSelection();
        if (!$isRangeSelection(selection) || selection.isCollapsed()) {
          setPos(null);
          return;
        }

        // Both of these hand React back what it already holds when nothing
        // moved or changed, so repeated calls do not re-render.
        const nextFormat = $readSelectionFormat(selection);
        setFormat((prev) => (sameFormat(prev, nextFormat) ? prev : nextFormat));

        const domSel = window.getSelection();
        if (!domSel || domSel.rangeCount === 0) return;
        const range = domSel.getRangeAt(0);
        const rect = range.getBoundingClientRect();
        if (rect.width === 0 && rect.height === 0) return;

        const next = { top: rect.top - 48, left: rect.left + rect.width / 2 };
        setPos((prev) => (prev && prev.top === next.top && prev.left === next.left ? prev : next));
      });
    };

    // Coalesce bursts of scroll events into one measurement per frame.
    let frame = 0;
    const onViewportChange = () => {
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        reposition();
      });
    };

    const unregister = editor.registerUpdateListener(reposition);
    // Capture so scrolling any ancestor (e.g. the app's <main>) is seen.
    document.addEventListener('scroll', onViewportChange, { capture: true, passive: true });
    window.addEventListener('resize', onViewportChange);
    return () => {
      unregister();
      document.removeEventListener('scroll', onViewportChange, { capture: true });
      window.removeEventListener('resize', onViewportChange);
      if (frame) cancelAnimationFrame(frame);
    };
  }, [editor]);

  const toggleLink = useCallback(() => {
    if (!format.link) {
      setLinkDialogOpen(true);
    } else {
      editor.dispatchCommand(TOGGLE_LINK_COMMAND, null);
    }
  }, [editor, format.link]);

  if (linkDialogOpen) {
    return (
      <InputDialog
        title="Insert link"
        placeholder="https://..."
        confirmLabel="Insert"
        onConfirm={(url) => {
          editor.dispatchCommand(TOGGLE_LINK_COMMAND, completeLinkUrl(url));
          setLinkDialogOpen(false);
        }}
        onCancel={() => setLinkDialogOpen(false)}
      />
    );
  }

  if (!pos) return null;

  const BUTTONS = [
    { icon: <Bold size={13} />, fmt: 'bold' as const, active: format.bold, label: 'Bold', title: hintFor(SHORTCUTS.bold) },
    { icon: <Italic size={13} />, fmt: 'italic' as const, active: format.italic, label: 'Italic', title: hintFor(SHORTCUTS.italic) },
    { icon: <Underline size={13} />, fmt: 'underline' as const, active: format.underline, label: 'Underline', title: hintFor(SHORTCUTS.underline) },
    { icon: <Strikethrough size={13} />, fmt: 'strikethrough' as const, active: format.strikethrough, label: 'Strikethrough', title: 'Strikethrough' },
    { icon: <Code2 size={13} />, fmt: 'code' as const, active: format.code, label: 'Inline code', title: 'Inline code' },
  ];

  return createPortal(
    <div
      ref={ref}
      role="toolbar"
      aria-label="Text formatting"
      className="fixed z-50 flex items-center gap-0.5 bg-[#1f1f1f] rounded-lg shadow-2xl px-1.5 py-1 -translate-x-1/2 pointer-events-auto"
      style={{ top: pos.top, left: pos.left }}
      onMouseDown={(e) => e.preventDefault()}
    >
      {BUTTONS.map(({ icon, fmt, active, label, title }) => (
        <button
          key={fmt}
          type="button"
          title={title}
          aria-label={label}
          aria-pressed={active}
          className={`w-7 h-7 flex items-center justify-center rounded transition-colors
            ${active ? 'bg-white/20 text-white' : 'text-gray-400 hover:text-white hover:bg-white/10'}`}
          {...activation(() => editor.dispatchCommand(FORMAT_TEXT_COMMAND, fmt))}
        >
          {icon}
        </button>
      ))}

      <div className="w-px h-4 bg-white/20 mx-0.5" aria-hidden="true" />

      <button
        type="button"
        title="Link"
        aria-label="Link"
        aria-pressed={format.link}
        className={`w-7 h-7 flex items-center justify-center rounded transition-colors
          ${format.link ? 'bg-white/20 text-white' : 'text-gray-400 hover:text-white hover:bg-white/10'}`}
        {...activation(toggleLink)}
      >
        <Link size={13} />
      </button>
    </div>,
    document.body,
  );
}
