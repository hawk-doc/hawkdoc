import { useLayoutEffect, useRef, type KeyboardEvent } from 'react';
import { isComposingKey } from '../lib/keyboard';
import { toSingleLineTitle } from '../lib/title';

interface DocumentTitleProps {
  value: string;
  onChange: (title: string) => void;
  /** Called when the user presses Enter, typically to move focus into the body. */
  onSubmit: () => void;
  maxLength: number;
}

/**
 * The editable document title above the page.
 *
 * It is a textarea so long titles wrap, but a title is a single line: Enter
 * moves on to the body (as in Notion and Google Docs) instead of inserting a
 * line break, and line breaks in pasted text become spaces.
 */
export function DocumentTitle({ value, onChange, onSubmit, maxLength }: DocumentTitleProps) {
  const ref = useRef<HTMLTextAreaElement>(null);

  // Fit the height to the text whenever the value changes, not only on typing,
  // so a long title loaded from another document is not clipped.
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${el.scrollHeight}px`;
  }, [value]);

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key !== 'Enter' || isComposingKey(e)) return;
    e.preventDefault();
    onSubmit();
  };

  return (
    <textarea
      ref={ref}
      value={value}
      onChange={(e) => onChange(toSingleLineTitle(e.target.value))}
      onKeyDown={handleKeyDown}
      placeholder="Untitled"
      aria-label="Document title"
      rows={1}
      // The API rejects titles longer than this; stop them here rather
      // than letting the save fail with a 400 the user never sees.
      maxLength={maxLength}
      className="w-full text-[28px] sm:text-[34px] lg:text-[40px] font-bold text-notion-text dark:text-[#e8eaed] placeholder-notion-muted dark:placeholder-[#5f6368]
                 border-none outline-none bg-transparent mb-8 leading-tight tracking-tight
                 resize-none overflow-hidden block"
    />
  );
}
