import { describe, it, expect } from 'vitest';
import { buildHtmlDocument, escapeHtml } from './htmlExport';

describe('escapeHtml', () => {
  it('escapes the characters that are special in HTML', () => {
    expect(escapeHtml(`<a href="x">Tom & Jerry's</a>`)).toBe(
      '&lt;a href=&quot;x&quot;&gt;Tom &amp; Jerry&#39;s&lt;/a&gt;',
    );
  });

  it('leaves plain text alone', () => {
    expect(escapeHtml('Quarterly plan')).toBe('Quarterly plan');
  });
});

describe('buildHtmlDocument', () => {
  it('escapes the title so it cannot close <title> or inject markup', () => {
    const html = buildHtmlDocument('Q&A </title><script>alert(1)</script>', '<p>Hi</p>');
    expect(html).toContain('<title>Q&amp;A &lt;/title&gt;&lt;script&gt;alert(1)&lt;/script&gt;</title>');
    expect(html).not.toContain('<script>');
  });

  it('keeps the title as text when the file is parsed', () => {
    const title = 'R&D <draft> "v2"';
    const doc = new DOMParser().parseFromString(buildHtmlDocument(title, '<p>Hi</p>'), 'text/html');
    expect(doc.title).toBe(title);
    expect(doc.head.children).toHaveLength(2);
  });

  it('inserts the body markup unchanged', () => {
    const doc = new DOMParser().parseFromString(
      buildHtmlDocument('Doc', '<h1>Heading</h1><p>Text</p>'),
      'text/html',
    );
    expect(doc.body.innerHTML.trim()).toBe('<h1>Heading</h1><p>Text</p>');
  });
});
