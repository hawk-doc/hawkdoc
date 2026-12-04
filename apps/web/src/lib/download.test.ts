import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { downloadBlob, downloadFilename, DOWNLOAD_URL_REVOKE_DELAY_MS } from './download';

describe('downloadFilename', () => {
  it('uses the title with the extension', () => {
    expect(downloadFilename('Quarterly plan', 'pdf')).toBe('Quarterly plan.pdf');
  });

  it('trims surrounding whitespace', () => {
    expect(downloadFilename('  Notes  ', 'md')).toBe('Notes.md');
  });

  it('falls back to "document" for an empty or blank title', () => {
    expect(downloadFilename('', 'docx')).toBe('document.docx');
    expect(downloadFilename('   ', 'html')).toBe('document.html');
  });
});

describe('downloadBlob', () => {
  const createObjectURL = vi.fn(() => 'blob:test-url');
  const revokeObjectURL = vi.fn();
  let clicked: { href: string; download: string; connected: boolean }[];

  beforeEach(() => {
    vi.useFakeTimers();
    clicked = [];
    Object.assign(URL, { createObjectURL, revokeObjectURL });
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      clicked.push({ href: this.href, download: this.download, connected: this.isConnected });
    });
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    createObjectURL.mockClear();
    revokeObjectURL.mockClear();
  });

  it('clicks an attached anchor pointing at the blob URL, then removes it', () => {
    downloadBlob(new Blob(['x']), 'a.md');
    expect(clicked).toEqual([{ href: 'blob:test-url', download: 'a.md', connected: true }]);
    expect(document.querySelector('a[download]')).toBeNull();
  });

  it('keeps the object URL alive until after the download has started', () => {
    downloadBlob(new Blob(['x']), 'a.pdf');
    expect(revokeObjectURL).not.toHaveBeenCalled();
    vi.advanceTimersByTime(DOWNLOAD_URL_REVOKE_DELAY_MS - 1);
    expect(revokeObjectURL).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(revokeObjectURL).toHaveBeenCalledWith('blob:test-url');
  });
});
