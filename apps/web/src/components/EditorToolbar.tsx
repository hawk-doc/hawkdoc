import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { InputDialog } from './InputDialog';
import {
  $getSelection,
  $isRangeSelection,
  $createParagraphNode,
  FORMAT_TEXT_COMMAND,
  FORMAT_ELEMENT_COMMAND,
  UNDO_COMMAND,
  REDO_COMMAND,
  CAN_UNDO_COMMAND,
  CAN_REDO_COMMAND,
  COMMAND_PRIORITY_CRITICAL,
} from 'lexical';
import { $patchStyleText, $getSelectionStyleValueForProperty } from '@lexical/selection';
import { TOGGLE_LINK_COMMAND } from '@lexical/link';
import { $isHeadingNode, $createHeadingNode } from '@lexical/rich-text';
import { $isQuoteNode, $createQuoteNode } from '@lexical/rich-text';
import { $isCodeNode, $createCodeNode } from '@lexical/code';
import {
  $isListNode,
  ListNode,
  INSERT_ORDERED_LIST_COMMAND,
  INSERT_UNORDERED_LIST_COMMAND,
} from '@lexical/list';
import { $getNearestNodeOfType, $insertNodeToNearestRoot } from '@lexical/utils';
import { $exportMarkdown } from '../lib/markdownExport';
import { $createImageNode } from '../nodes/ImageNode';
import { uploadImage } from '../lib/documentApi';
import { useAuth } from '../context/AuthContext';
import { BLOCK_TYPES, FONT_FAMILIES, FONT_SIZES } from '../constants/editor';
import { SHORTCUTS, hintFor } from '../lib/shortcuts';
import { $readSelectionFormat, sameFormat, EMPTY_FORMAT } from '../lib/selectionFormat';
import type { BlockType, EditorToolbarProps } from '../interfaces';
import {
  Bold,
  Italic,
  Underline,
  Strikethrough,
  Code2,
  Link,
  AlignLeft,
  AlignCenter,
  AlignRight,
  AlignJustify,
  ChevronDown,
  MoreHorizontal,
  Download,
  FileText,
  FileDown,
  FileType2,
  FileUp,
  Undo2,
  Redo2,
  Check,
  Globe,
  ImagePlus,
  Type,
  Highlighter,
  Maximize2,
  ClipboardCopy,
  History,
} from 'lucide-react';
import { preloadPdfExport } from '../lib/pdfExport';
import { preloadDocxExport } from '../lib/docxExport';
import { preloadDocxImport } from '../lib/docxImport';
import { downloadBlob, downloadFilename } from '../lib/download';
import { buildHtmlDocument } from '../lib/htmlExport';



const TEXT_COLORS = [
  { label: 'Clear', value: '' },
  { label: 'Black', value: '#1a1a1a' },
  { label: 'Dark gray', value: '#444746' },
  { label: 'Gray', value: '#80868b' },
  { label: 'Red', value: '#d93025' },
  { label: 'Orange', value: '#e8710a' },
  { label: 'Yellow', value: '#f29900' },
  { label: 'Green', value: '#1e8e3e' },
  { label: 'Teal', value: '#007b83' },
  { label: 'Blue', value: '#1a73e8' },
  { label: 'Purple', value: '#9334e6' },
  { label: 'Pink', value: '#e52592' },
];

const HIGHLIGHT_COLORS = [
  { label: 'None', value: '' },
  { label: 'Yellow', value: '#fef08a' },
  { label: 'Green', value: '#bbf7d0' },
  { label: 'Blue', value: '#bfdbfe' },
  { label: 'Pink', value: '#fbcfe8' },
  { label: 'Orange', value: '#fed7aa' },
  { label: 'Purple', value: '#e9d5ff' },
  { label: 'Red', value: '#fecaca' },
];


/** Renders editor formatting controls, document actions, and platform-specific shortcut hints. */
export function EditorToolbar({ editor, onExportPDF, onExportDOCX, onImportDOCX, onOpenHistory, isSaving, title, onToggleFocusMode, collabStatus }: EditorToolbarProps) {
  const [canUndo, setCanUndo] = useState(false);
  const [canRedo, setCanRedo] = useState(false);
  const [blockType, setBlockType] = useState<BlockType>('paragraph');
  const [format, setFormat] = useState(EMPTY_FORMAT);
  const [fontFamily, setFontFamily] = useState('Inter');
  const [fontSize, setFontSize] = useState('16');
  const [fontSizeInput, setFontSizeInput] = useState('16');
  const [textColor, setTextColor] = useState('');
  const [highlightColor, setHighlightColor] = useState('');
  const [blockOpen, setBlockOpen] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  // Secondary controls are collapsed below `lg`, where they'd otherwise wrap
  // the toolbar into many rows. `lg:contents` keeps the desktop layout as-is.
  const [moreOpen, setMoreOpen] = useState(false);
  const [fontFamilyOpen, setFontFamilyOpen] = useState(false);
  const [fontSizeOpen, setFontSizeOpen] = useState(false);
  const [colorOpen, setColorOpen] = useState(false);
  const [highlightOpen, setHighlightOpen] = useState(false);
  const [linkDialogOpen, setLinkDialogOpen] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const blockRef = useRef<HTMLDivElement>(null);
  const exportRef = useRef<HTMLDivElement>(null);
  const fontFamilyRef = useRef<HTMLDivElement>(null);
  const fontSizeRef = useRef<HTMLDivElement>(null);
  const colorRef = useRef<HTMLDivElement>(null);
  const highlightRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const docxInputRef = useRef<HTMLInputElement>(null);

  const updateToolbar = useCallback(() => {
    const selection = $getSelection();
    if (!$isRangeSelection(selection)) return;

    const anchorNode = selection.anchor.getNode();
    const element =
      anchorNode.getKey() === 'root' ? anchorNode : anchorNode.getTopLevelElement();

    if (element) {
      if ($isHeadingNode(element)) {
        setBlockType(element.getTag() as BlockType);
      } else if ($isListNode(element)) {
        const parent = $getNearestNodeOfType(anchorNode, ListNode);
        setBlockType(parent?.getListType() === 'bullet' ? 'bullet' : 'number');
      } else if ($isQuoteNode(element)) {
        setBlockType('quote');
      } else if ($isCodeNode(element)) {
        setBlockType('code');
      } else {
        setBlockType('paragraph');
      }
    }

    // Typing a character inside a paragraph changes none of what the toolbar
    // shows. Returning the state React already holds bails it out of the
    // re-render, which otherwise happened for every keystroke.
    const nextFormat = $readSelectionFormat(selection);
    setFormat((prev) => (sameFormat(prev, nextFormat) ? prev : nextFormat));

    // Font family
    const rawFamily = $getSelectionStyleValueForProperty(selection, 'font-family', 'Inter');
    const normalizedFamily = rawFamily.replace(/['"]/g, '').split(',')[0].trim();
    const matchedFamily = FONT_FAMILIES.find(
      (f) => f.label.toLowerCase() === normalizedFamily.toLowerCase(),
    );
    setFontFamily(matchedFamily?.label ?? 'Inter');

    // Font size
    const rawSize = $getSelectionStyleValueForProperty(selection, 'font-size', '16px');
    const sizeNum = rawSize.replace('px', '').trim();
    setFontSize(sizeNum || '16');
    setFontSizeInput(sizeNum || '16');

    // Text color
    setTextColor($getSelectionStyleValueForProperty(selection, 'color', ''));

    // Highlight color
    const bg = $getSelectionStyleValueForProperty(selection, 'background-color', '');
    setHighlightColor(bg === 'transparent' ? '' : bg);
  }, []);

  useEffect(() => {
    return editor.registerUpdateListener(({ editorState }) => {
      editorState.read(updateToolbar);
    });
  }, [editor, updateToolbar]);

  useEffect(() => {
    const unregUndo = editor.registerCommand(
      CAN_UNDO_COMMAND,
      (payload) => { setCanUndo(payload); return false; },
      COMMAND_PRIORITY_CRITICAL,
    );
    const unregRedo = editor.registerCommand(
      CAN_REDO_COMMAND,
      (payload) => { setCanRedo(payload); return false; },
      COMMAND_PRIORITY_CRITICAL,
    );
    return () => { unregUndo(); unregRedo(); };
  }, [editor]);

  // Close dropdowns on outside click
  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (!blockRef.current?.contains(e.target as Node)) setBlockOpen(false);
      if (!exportRef.current?.contains(e.target as Node)) setExportOpen(false);
      if (!fontFamilyRef.current?.contains(e.target as Node)) setFontFamilyOpen(false);
      if (!fontSizeRef.current?.contains(e.target as Node)) setFontSizeOpen(false);
      if (!colorRef.current?.contains(e.target as Node)) setColorOpen(false);
      if (!highlightRef.current?.contains(e.target as Node)) setHighlightOpen(false);
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  const changeBlockType = useCallback(
    (type: BlockType) => {
      editor.update(() => {
        const selection = $getSelection();
        if (!$isRangeSelection(selection)) return;
        const el = selection.anchor.getNode().getTopLevelElement();
        if (!el) return;
        if (type === 'paragraph') el.replace($createParagraphNode());
        else if (type === 'h1' || type === 'h2' || type === 'h3')
          el.replace($createHeadingNode(type));
        else if (type === 'quote') el.replace($createQuoteNode());
        else if (type === 'code') el.replace($createCodeNode());
      });
      if (type === 'bullet') editor.dispatchCommand(INSERT_UNORDERED_LIST_COMMAND, undefined);
      if (type === 'number') editor.dispatchCommand(INSERT_ORDERED_LIST_COMMAND, undefined);
      setBlockOpen(false);
      editor.focus();
    },
    [editor],
  );

  const applyFontFamily = useCallback(
    (label: string) => {
      const family = FONT_FAMILIES.find((f) => f.label === label);
      if (!family) return;
      editor.update(() => {
        const selection = $getSelection();
        if (!$isRangeSelection(selection)) return;
        $patchStyleText(selection, { 'font-family': family.css });
      });
      setFontFamily(label);
      setFontFamilyOpen(false);
      editor.focus();
    },
    [editor],
  );

  const applyFontSize = useCallback(
    (size: string) => {
      const num = parseInt(size, 10);
      if (!num || num < 1 || num > 400) return;
      editor.update(() => {
        const selection = $getSelection();
        if (!$isRangeSelection(selection)) return;
        $patchStyleText(selection, { 'font-size': `${num}px` });
      });
      setFontSize(String(num));
      setFontSizeInput(String(num));
      setFontSizeOpen(false);
      editor.focus();
    },
    [editor],
  );

  const toggleLink = useCallback(() => {
    if (!format.link) {
      setLinkDialogOpen(true);
    } else {
      editor.dispatchCommand(TOGGLE_LINK_COMMAND, null);
    }
  }, [editor, format.link]);

  const applyTextColor = useCallback((color: string) => {
    editor.update(() => {
      const selection = $getSelection();
      if (!$isRangeSelection(selection)) return;
      $patchStyleText(selection, { color: color || '' });
    });
    setTextColor(color);
    editor.focus();
  }, [editor]);

  const applyHighlightColor = useCallback((color: string) => {
    editor.update(() => {
      const selection = $getSelection();
      if (!$isRangeSelection(selection)) return;
      $patchStyleText(selection, { 'background-color': color || '' });
    });
    setHighlightColor(color);
    editor.focus();
  }, [editor]);

  const getMarkdownString = useCallback((): string => {
    let md = '';
    editor.getEditorState().read(() => {
      md = $exportMarkdown();
    });
    return md;
  }, [editor]);

  const exportMarkdown = useCallback(() => {
    downloadBlob(new Blob([getMarkdownString()], { type: 'text/markdown' }), downloadFilename(title, 'md'));
    setExportOpen(false);
  }, [getMarkdownString, title]);

  const exportHTML = useCallback(() => {
    const root = editor.getRootElement();
    if (!root) return;
    const html = buildHtmlDocument(title, root.innerHTML);
    downloadBlob(new Blob([html], { type: 'text/html' }), downloadFilename(title, 'html'));
    setExportOpen(false);
  }, [editor, title]);

  const copyMarkdown = useCallback(() => {
    setActionError(null);
    setExportOpen(false);
    const fail = (err: unknown) => {
      console.error('Copy as Markdown failed:', err);
      setActionError('Could not copy Markdown to the clipboard');
    };
    // navigator.clipboard is undefined in insecure contexts, and writeText may reject.
    if (!navigator.clipboard) {
      fail(new Error('Clipboard API unavailable'));
      return;
    }
    navigator.clipboard.writeText(getMarkdownString()).catch(fail);
  }, [getMarkdownString]);

  const { token } = useAuth();
  const imageUploadMutation = useMutation({
    mutationFn: (file: File) => uploadImage(file, token),
    onMutate: () => { setActionError(null); },
    onSuccess: ({ url }, file) => {
      const apiUrl = (import.meta.env.VITE_API_URL as string | undefined) ?? 'http://localhost:3001';
      editor.update(() => {
        $insertNodeToNearestRoot($createImageNode(`${apiUrl}${url}`, file.name));
      });
    },
    onError: (err) => {
      console.error('Image upload failed:', err);
      setActionError(err instanceof Error ? err.message : 'Image upload failed');
    },
  });

  const handleImageUpload = useCallback(
    (file: File) => { imageUploadMutation.mutate(file); },
    [imageUploadMutation],
  );

  const currentLabel = BLOCK_TYPES.find((b) => b.type === blockType)?.label ?? 'Paragraph';

  return (
    <>
    {linkDialogOpen && (
      <InputDialog
        title="Insert link"
        placeholder="https://..."
        confirmLabel="Insert"
        onConfirm={(url) => {
          editor.dispatchCommand(TOGGLE_LINK_COMMAND, url);
          setLinkDialogOpen(false);
          editor.focus();
        }}
        onCancel={() => { setLinkDialogOpen(false); editor.focus(); }}
      />
    )}
    <div role="toolbar" aria-label="Editor toolbar" className="sticky top-0 z-40 bg-white dark:bg-[#202020] border-b border-[#dadce0] dark:border-[#3c4043]">
      <div className="flex items-center gap-0.5 px-2 py-1 flex-wrap">
        <div className={`${moreOpen ? 'flex w-full flex-wrap items-center gap-0.5' : 'hidden'} lg:contents`}>
        {/* Undo / Redo */}
        <Btn label="Undo" title={hintFor(SHORTCUTS.undo)} disabled={!canUndo} onMouseDown={() => editor.dispatchCommand(UNDO_COMMAND, undefined)}>
          <Undo2 size={16} />
        </Btn>
        <Btn label="Redo" title={hintFor(SHORTCUTS.redo)} disabled={!canRedo} onMouseDown={() => editor.dispatchCommand(REDO_COMMAND, undefined)}>
          <Redo2 size={16} />
        </Btn>

        <Sep />

        {/* Block type dropdown */}
        <div className="relative" ref={blockRef}>
          <button
            type="button"
            className="flex items-center gap-1.5 h-7 px-2.5 rounded-md text-sm text-[#444746] dark:text-[#c4c7c5] hover:bg-[#f1f3f4] dark:hover:bg-[#2d2f31] transition-colors"
            onClick={() => setBlockOpen((v) => !v)}
          >
            <span className="min-w-[82px] text-left">{currentLabel}</span>
            <ChevronDown size={12} className="text-notion-muted" />
          </button>

          {blockOpen && (
            <div className="absolute top-full left-0 mt-1 w-44 bg-white dark:bg-[#2d2f31] rounded-xl shadow-xl border border-notion-border dark:border-[#3c4043] py-1 z-50">
              {BLOCK_TYPES.map(({ type, label }) => (
                <button
                  key={type}
                  type="button"
                  className="w-full flex items-center justify-between px-3 py-1.5 text-sm text-notion-text dark:text-[#e8eaed] hover:bg-notion-hover dark:hover:bg-[#3c4043] transition-colors"
                  onMouseDown={(e) => {
                    e.preventDefault();
                    changeBlockType(type);
                  }}
                >
                  <span>{label}</span>
                  {blockType === type && <Check size={12} className="text-notion-accent" />}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Font family dropdown */}
        <div className="relative" ref={fontFamilyRef}>
          <button
            type="button"
            className="flex items-center gap-1.5 h-7 px-2.5 rounded-md text-sm text-[#444746] dark:text-[#c4c7c5] hover:bg-[#f1f3f4] dark:hover:bg-[#2d2f31] transition-colors"
            onClick={() => setFontFamilyOpen((v) => !v)}
            style={{ fontFamily }}
          >
            <span className="min-w-[110px] text-left truncate">{fontFamily}</span>
            <ChevronDown size={12} className="text-notion-muted flex-shrink-0" />
          </button>

          {fontFamilyOpen && (
            <div className="absolute top-full left-0 mt-1 w-52 bg-white dark:bg-[#2d2f31] rounded-xl shadow-xl border border-notion-border dark:border-[#3c4043] py-1 z-50">
              {FONT_FAMILIES.map(({ label, css }) => (
                <button
                  key={label}
                  type="button"
                  className="w-full flex items-center justify-between px-3 py-1.5 text-sm text-notion-text dark:text-[#e8eaed] hover:bg-notion-hover dark:hover:bg-[#3c4043] transition-colors"
                  style={{ fontFamily: css }}
                  onMouseDown={(e) => {
                    e.preventDefault();
                    applyFontFamily(label);
                  }}
                >
                  <span>{label}</span>
                  {fontFamily === label && <Check size={12} className="text-notion-accent" />}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Font size */}
        <div className="relative" ref={fontSizeRef}>
          <div className="flex items-center h-7 rounded-md border border-notion-border dark:border-[#3c4043] overflow-hidden">
            <input
              type="text"
              value={fontSizeInput}
              onChange={(e) => setFontSizeInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  applyFontSize(fontSizeInput);
                }
              }}
              onBlur={() => applyFontSize(fontSizeInput)}
              onFocus={() => setFontSizeOpen(true)}
              className="w-10 text-center text-sm text-notion-text dark:text-[#c4c7c5] bg-transparent px-1 focus:outline-none"
              aria-label="Font size"
            />
            <button
              type="button"
              className="px-1 h-full hover:bg-notion-hover dark:hover:bg-[#2d2f31] transition-colors flex items-center border-l border-notion-border dark:border-[#3c4043]"
              onMouseDown={(e) => {
                e.preventDefault();
                setFontSizeOpen((v) => !v);
              }}
            >
              <ChevronDown size={10} className="text-notion-muted" />
            </button>
          </div>

          {fontSizeOpen && (
            <div className="absolute top-full left-0 mt-1 w-20 bg-white dark:bg-[#2d2f31] rounded-xl shadow-xl border border-notion-border dark:border-[#3c4043] py-1 z-50 max-h-56 overflow-y-auto">
              {FONT_SIZES.map((size) => (
                <button
                  key={size}
                  type="button"
                  className="w-full flex items-center justify-between px-3 py-1 text-sm text-notion-text dark:text-[#e8eaed] hover:bg-notion-hover dark:hover:bg-[#3c4043] transition-colors"
                  onMouseDown={(e) => {
                    e.preventDefault();
                    applyFontSize(size);
                  }}
                >
                  <span>{size}</span>
                  {fontSize === size && <Check size={10} className="text-notion-accent" />}
                </button>
              ))}
            </div>
          )}
        </div>

        </div>

        <Sep />

        {/* Text format */}
        <Btn label="Bold" title={hintFor(SHORTCUTS.bold)} active={format.bold} onMouseDown={() => editor.dispatchCommand(FORMAT_TEXT_COMMAND, 'bold')}>
          <Bold size={16} />
        </Btn>
        <Btn label="Italic" title={hintFor(SHORTCUTS.italic)} active={format.italic} onMouseDown={() => editor.dispatchCommand(FORMAT_TEXT_COMMAND, 'italic')}>
          <Italic size={16} />
        </Btn>
        <Btn label="Underline" title={hintFor(SHORTCUTS.underline)} active={format.underline} onMouseDown={() => editor.dispatchCommand(FORMAT_TEXT_COMMAND, 'underline')}>
          <Underline size={16} />
        </Btn>
        <Btn label="Strikethrough" active={format.strikethrough} onMouseDown={() => editor.dispatchCommand(FORMAT_TEXT_COMMAND, 'strikethrough')}>
          <Strikethrough size={16} />
        </Btn>
        <Btn label="Inline code" active={format.code} onMouseDown={() => editor.dispatchCommand(FORMAT_TEXT_COMMAND, 'code')}>
          <Code2 size={16} />
        </Btn>
        <Btn label="Link" active={format.link} onMouseDown={toggleLink}>
          <Link size={16} />
        </Btn>

        <Sep />

        <div className={`${moreOpen ? 'flex w-full flex-wrap items-center gap-0.5' : 'hidden'} lg:contents`}>
        {/* Text color */}
        <div className="relative" ref={colorRef}>
          <button
            type="button"
            title="Text color"
            className="w-8 h-8 flex flex-col items-center justify-center rounded transition-colors text-[#444746] dark:text-[#c4c7c5] hover:bg-[#f1f3f4] dark:hover:bg-[#2d2f31]"
            onMouseDown={(e) => { e.preventDefault(); setColorOpen((v) => !v); setHighlightOpen(false); }}
          >
            <Type size={13} />
            <div
              className="w-4 h-[3px] rounded-sm mt-0.5 [background-color:var(--indicator-color)]"
              style={{ '--indicator-color': textColor || '#1a1a1a' } as React.CSSProperties}
            />
          </button>
          {colorOpen && (
            <ColorPalette
              colors={TEXT_COLORS}
              onSelect={(color) => { applyTextColor(color); setColorOpen(false); }}
            />
          )}
        </div>

        {/* Highlight color */}
        <div className="relative" ref={highlightRef}>
          <button
            type="button"
            title="Highlight color"
            className="w-8 h-8 flex flex-col items-center justify-center rounded transition-colors text-[#444746] dark:text-[#c4c7c5] hover:bg-[#f1f3f4] dark:hover:bg-[#2d2f31]"
            onMouseDown={(e) => { e.preventDefault(); setHighlightOpen((v) => !v); setColorOpen(false); }}
          >
            <Highlighter size={13} />
            <div
              className={`w-4 h-[3px] rounded-sm mt-0.5 [background-color:var(--indicator-color)] ${highlightColor ? 'border-0' : 'border border-[#dadce0] dark:border-[#3c4043]'}`}
              style={{ '--indicator-color': highlightColor || 'transparent' } as React.CSSProperties}
            />
          </button>
          {highlightOpen && (
            <ColorPalette
              colors={HIGHLIGHT_COLORS}
              onSelect={(color) => { applyHighlightColor(color); setHighlightOpen(false); }}
            />
          )}
        </div>

        <Sep />

        {/* Alignment */}
        <Btn label="Align left" onMouseDown={() => editor.dispatchCommand(FORMAT_ELEMENT_COMMAND, 'left')}>
          <AlignLeft size={16} />
        </Btn>
        <Btn label="Align center" onMouseDown={() => editor.dispatchCommand(FORMAT_ELEMENT_COMMAND, 'center')}>
          <AlignCenter size={16} />
        </Btn>
        <Btn label="Align right" onMouseDown={() => editor.dispatchCommand(FORMAT_ELEMENT_COMMAND, 'right')}>
          <AlignRight size={16} />
        </Btn>
        <Btn label="Justify" onMouseDown={() => editor.dispatchCommand(FORMAT_ELEMENT_COMMAND, 'justify')}>
          <AlignJustify size={16} />
        </Btn>

        <Sep />

        {/* Image upload */}
        <Btn label="Upload image" onMouseDown={() => fileInputRef.current?.click()}>
          <ImagePlus size={16} />
        </Btn>
        <input
          ref={fileInputRef}
          type="file"
          accept="image/png,image/jpeg,image/gif,image/webp"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) void handleImageUpload(file);
            e.target.value = '';
          }}
        />

        {actionError && (
          <span
            role="alert"
            className="flex items-center gap-1 text-xs text-red-600 dark:text-red-400 ml-1"
          >
            {actionError}
            <button
              type="button"
              aria-label="Dismiss"
              onClick={() => { setActionError(null); }}
              className="px-1 rounded hover:bg-[#f1f3f4] dark:hover:bg-[#2d2f31]"
            >
              ×
            </button>
          </span>
        )}

        {/* Focus mode */}
        <Btn label="Focus mode" onMouseDown={onToggleFocusMode}>
          <Maximize2 size={16} />
        </Btn>

        </div>

        {/* More formatting — only below lg, where the groups above are hidden */}
        <button
          type="button"
          title={moreOpen ? 'Fewer options' : 'More options'}
          aria-expanded={moreOpen}
          onMouseDown={(e) => { e.preventDefault(); setMoreOpen((v) => !v); }}
          className={`lg:hidden w-8 h-8 flex items-center justify-center rounded transition-colors ${
            moreOpen
              ? 'bg-[#d3e3fd] text-[#1a73e8] dark:bg-[#1a3a5c] dark:text-[#8ab4f8]'
              : 'text-[#444746] dark:text-[#c4c7c5] hover:bg-[#f1f3f4] dark:hover:bg-[#2d2f31]'
          }`}
        >
          <MoreHorizontal size={16} />
        </button>

        {/* Status + Export, right-aligned. `ml-auto` keeps them on this row
            when there's space; a flex-1 spacer would force a wrap. */}
        <div className="ml-auto flex items-center gap-0.5">

        {/* Save / collab status */}
        {collabStatus ? (
          <div className="hidden sm:flex items-center gap-1.5 text-xs mr-2">
            <span
              className={`w-2 h-2 rounded-full flex-shrink-0 ${
                collabStatus === 'connected'
                  ? 'bg-emerald-500'
                  : collabStatus === 'connecting'
                    ? 'bg-yellow-400 animate-pulse'
                    : 'bg-red-400'
              }`}
            />
            <span
              className={
                collabStatus === 'connected'
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : 'text-notion-muted dark:text-[#9aa0a6]'
              }
            >
              {collabStatus === 'connected'
                ? 'Live'
                : collabStatus === 'connecting'
                  ? 'Connecting…'
                  : 'Offline'}
            </span>
          </div>
        ) : (
          <div className={`hidden sm:flex items-center gap-1.5 text-xs mr-2 ${isSaving ? 'text-notion-muted dark:text-[#9aa0a6]' : 'text-emerald-600 dark:text-emerald-400'}`}>
            {isSaving ? (
              <>
                <span className="w-3 h-3 rounded-full border-2 border-t-transparent border-notion-muted animate-spin inline-block" />
                Saving…
              </>
            ) : (
              <>
                <Check size={12} />
                Saved
              </>
            )}
          </div>
        )}

        <Sep />

        {/* Version history */}
        <button
          type="button"
          onClick={onOpenHistory}
          title="Version history"
          aria-label="Version history"
          className="flex h-8 w-8 items-center justify-center rounded text-[#444746] transition-colors hover:bg-[#f1f3f4] dark:text-[#c4c7c5] dark:hover:bg-[#2d2f31]"
        >
          <History size={16} />
        </button>

        {/* Export dropdown */}
        <div className="relative" ref={exportRef}>
          <button
            type="button"
            className="flex items-center gap-1.5 h-7 px-2.5 sm:px-3 bg-notion-text text-white rounded-lg text-sm font-medium hover:bg-opacity-80 transition-opacity"
            onClick={() => setExportOpen((v) => !v)}
            onPointerEnter={() => { preloadPdfExport(); preloadDocxExport(); preloadDocxImport(); }}
            onFocus={() => { preloadPdfExport(); preloadDocxExport(); preloadDocxImport(); }}
            title="Export"
          >
            <Download size={13} />
            <span className="hidden sm:inline">Export</span>
            <ChevronDown size={11} className="opacity-70" />
          </button>

          {exportOpen && (
            <div className="absolute top-full right-0 mt-1 w-48 bg-white dark:bg-[#2d2f31] rounded-xl shadow-xl border border-notion-border dark:border-[#3c4043] py-1 z-50">
              <ExportItem
                icon={<FileText size={14} className="text-red-500" />}
                label="Export as PDF"
                onClick={() => { onExportPDF(); setExportOpen(false); }}
              />
              <ExportItem
                icon={<FileType2 size={14} className="text-sky-600" />}
                label="Export as Word (.docx)"
                onClick={() => { onExportDOCX(); setExportOpen(false); }}
              />

              <div className="my-1 border-t border-notion-border dark:border-[#3c4043]" />

              <ExportItem
                icon={<FileUp size={14} className="text-sky-600" />}
                label="Import Word (.docx)"
                onClick={() => { docxInputRef.current?.click(); setExportOpen(false); }}
              />
              <input
                ref={docxInputRef}
                type="file"
                accept=".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) onImportDOCX(file);
                  e.target.value = '';
                }}
              />
              <ExportItem
                icon={<FileDown size={14} className="text-blue-500" />}
                label="Export as Markdown"
                onClick={exportMarkdown}
              />
              <ExportItem
                icon={<ClipboardCopy size={14} className="text-blue-400" />}
                label="Copy as Markdown"
                onClick={copyMarkdown}
              />
              <ExportItem
                icon={<Globe size={14} className="text-orange-500" />}
                label="Export as HTML"
                onClick={exportHTML}
              />
            </div>
          )}
        </div>
        </div>
      </div>
    </div>
    </>
  );
}

function Btn({
  children,
  label,
  title,
  active,
  disabled,
  onMouseDown,
}: {
  children: React.ReactNode;
  /** Accessible name; icon-only buttons have no text for screen readers */
  label: string;
  /** Tooltip, e.g. with a shortcut hint; defaults to the label */
  title?: string;
  /** Set only on toggles, so plain actions don't announce a pressed state */
  active?: boolean;
  disabled?: boolean;
  /**
   * Runs on mousedown for pointers (preventDefault keeps the editor's
   * selection) and on click for keyboard activation (Enter/Space), which
   * fires no mousedown.
   */
  onMouseDown?: () => void;
}) {
  return (
    <button
      type="button"
      title={title ?? label}
      aria-label={label}
      aria-pressed={active}
      disabled={disabled}
      className={`w-8 h-8 flex items-center justify-center rounded transition-colors ${
      disabled
        ? 'text-[#bdc1c6] dark:text-[#5f6368] cursor-not-allowed'
        : active
        ? 'bg-[#d3e3fd] text-[#1a73e8] dark:bg-[#1a3a5c] dark:text-[#8ab4f8]'
        : 'text-[#444746] dark:text-[#c4c7c5] hover:bg-[#f1f3f4] dark:hover:bg-[#2d2f31]'
    }`}
      onMouseDown={(e) => {
        e.preventDefault();
        if (!disabled) onMouseDown?.();
      }}
      onClick={(e) => {
        // detail is the click count: 0 means the keyboard activated the
        // button. Pointer clicks already ran the action on mousedown.
        if (e.detail === 0 && !disabled) onMouseDown?.();
      }}
    >
      {children}
    </button>
  );
}

function Sep() {
  return <div className="w-px h-5 bg-[#dadce0] dark:bg-[#3c4043] mx-1 flex-shrink-0" />;
}

function ExportItem({
  icon,
  label,
  onClick,
}: {
  icon: React.ReactNode;
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      className="w-full flex items-center gap-2.5 px-3 py-2 text-sm text-notion-text dark:text-[#e8eaed] hover:bg-notion-hover dark:hover:bg-[#3c4043] transition-colors"
      onClick={onClick}
    >
      {icon}
      {label}
    </button>
  );
}

function ColorPalette({
  colors,
  onSelect,
}: {
  colors: { label: string; value: string }[];
  onSelect: (color: string) => void;
}) {
  return (
    <div className="absolute top-full left-0 mt-1 p-2 bg-white dark:bg-[#2d2f31] rounded-xl shadow-xl border border-notion-border dark:border-[#3c4043] z-50">
      <div className="grid grid-cols-6 gap-1">
        {colors.map(({ label, value }) => (
          <button
            key={label}
            type="button"
            title={label}
            className="w-6 h-6 rounded-md border border-[#dadce0] dark:border-[#3c4043] hover:scale-110 transition-transform flex items-center justify-center [background-color:var(--swatch-color)]"
            style={{ '--swatch-color': value || 'transparent' } as React.CSSProperties}
            onMouseDown={(e) => { e.preventDefault(); }}
            onClick={() => onSelect(value)}
          >
            {!value && <span className="text-[9px] text-[#80868b]">✕</span>}
          </button>
        ))}
      </div>
    </div>
  );
}
