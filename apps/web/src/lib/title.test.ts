import { describe, it, expect } from 'vitest';
import { toSingleLineTitle } from './title';

describe('toSingleLineTitle', () => {
  it('turns every kind of line break into one space', () => {
    expect(toSingleLineTitle('a\nb\r\nc\rd')).toBe('a b c d');
  });

  it('leaves a single-line title alone', () => {
    expect(toSingleLineTitle('Quarterly plan')).toBe('Quarterly plan');
  });
});
