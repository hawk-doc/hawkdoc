/**
 * Whether an <img> src from pasted or imported HTML may become an ImageNode.
 *
 * Only http(s) URLs and same-origin paths are kept: ImageNode stores URLs, not
 * base64 payloads, so `data:` (and `blob:`, which dies with the page) images
 * are dropped, as are `javascript:` and other schemes.
 */
export function isImportableImageSrc(src: string | null | undefined): src is string {
  const value = src?.trim();
  if (!value) return false;
  // Root-relative and protocol-relative paths resolve to http(s)
  if (value.startsWith('/')) return true;
  return isHttp(value);
}

function isHttp(value: string): boolean {
  try {
    const { protocol } = new URL(value);
    return protocol === 'http:' || protocol === 'https:';
  } catch {
    return false;
  }
}
