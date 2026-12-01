import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { DocumentTitle } from './DocumentTitle';

function setup(value = 'Plan') {
  const onChange = vi.fn();
  const onSubmit = vi.fn();
  const utils = render(
    <DocumentTitle value={value} onChange={onChange} onSubmit={onSubmit} maxLength={200} />,
  );
  const input = screen.getByRole('textbox', { name: 'Document title' }) as HTMLTextAreaElement;
  return { ...utils, input, onChange, onSubmit };
}

describe('DocumentTitle', () => {
  it('has an accessible name and the max length', () => {
    const { input } = setup();
    expect(input.maxLength).toBe(200);
    expect(input.value).toBe('Plan');
  });

  it('Enter submits instead of inserting a line break', () => {
    const { input, onSubmit } = setup();
    const notPrevented = fireEvent.keyDown(input, { key: 'Enter' });
    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(notPrevented).toBe(false);
  });

  it('Shift+Enter also does not insert a line break', () => {
    const { input, onSubmit } = setup();
    expect(fireEvent.keyDown(input, { key: 'Enter', shiftKey: true })).toBe(false);
    expect(onSubmit).toHaveBeenCalledTimes(1);
  });

  it('ignores Enter while an IME is composing', () => {
    const { input, onSubmit } = setup();
    expect(fireEvent.keyDown(input, { key: 'Enter', isComposing: true })).toBe(true);
    expect(fireEvent.keyDown(input, { key: 'Enter', keyCode: 229 })).toBe(true);
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('ignores other keys', () => {
    const { input, onSubmit } = setup();
    expect(fireEvent.keyDown(input, { key: 'a' })).toBe(true);
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('turns pasted line breaks into spaces', () => {
    const { input, onChange } = setup('');
    fireEvent.change(input, { target: { value: 'Line one\nLine two\r\nthree' } });
    expect(onChange).toHaveBeenCalledWith('Line one Line two three');
  });

  it('resizes to fit when the value changes without typing', () => {
    const { input, rerender, onChange, onSubmit } = setup('Short');
    Object.defineProperty(input, 'scrollHeight', { configurable: true, value: 120 });
    rerender(
      <DocumentTitle value={'A much longer title '.repeat(5)} onChange={onChange} onSubmit={onSubmit} maxLength={200} />,
    );
    expect(input.style.height).toBe('120px');
  });
});
