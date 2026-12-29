import { describe, expect, it } from 'vitest';
import { completeLinkUrl } from './linkUrl';

describe('completeLinkUrl', () => {
  it.each([
    ['example.com', 'https://example.com'],
    ['  www.example.co.uk/a?b=c#d ', 'https://www.example.co.uk/a?b=c#d'],
    ['example.com:8080/path', 'https://example.com:8080/path'],
    ['example.com?q=me@site.org', 'https://example.com?q=me@site.org'],
    ['münchen.de', 'https://münchen.de'],
    ['xn--mnchen-3ya.de', 'https://xn--mnchen-3ya.de'],
    ['192.168.1.10:3000', 'https://192.168.1.10:3000'],
  ])('adds https:// to the bare address %s', (input, expected) => {
    expect(completeLinkUrl(input)).toBe(expected);
  });

  it.each([
    ['localhost:5173/doc', 'http://localhost:5173/doc'],
    ['127.0.0.1', 'http://127.0.0.1'],
  ])('adds http:// to the local server %s', (input, expected) => {
    expect(completeLinkUrl(input)).toBe(expected);
  });

  it('adds mailto: to an email address', () => {
    expect(completeLinkUrl('jane.doe+work@example.com')).toBe('mailto:jane.doe+work@example.com');
  });

  it.each([
    'https://example.com',
    'HTTP://example.com',
    'mailto:jane@example.com',
    'tel:12345',
    '//cdn.example.com/x',
    '/docs/page',
    './page',
    '#section',
    'localhostess',
    'two words.com',
    'javascript:alert(1)',
  ])('leaves %s as typed', (input) => {
    expect(completeLinkUrl(input)).toBe(input);
  });
});
