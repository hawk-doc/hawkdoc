/**
 * How long a download's object URL is kept alive after the click. Revoking it
 * straight away can cancel the download in Firefox and Safari, which read the
 * blob asynchronously after `click()` returns.
 */
export const DOWNLOAD_URL_REVOKE_DELAY_MS = 10_000;

/** `<title>.<ext>`, falling back to "document" for an empty or blank title. */
export function downloadFilename(title: string, extension: string): string {
  return `${title.trim() || 'document'}.${extension}`;
}

/**
 * Save a blob as a file. The anchor is attached to the document for the click
 * (some browsers ignore clicks on detached anchors) and the object URL is
 * revoked later rather than immediately, so the download is never cut off.
 */
export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.hidden = true;
  document.body.appendChild(a);
  try {
    a.click();
  } finally {
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), DOWNLOAD_URL_REVOKE_DELAY_MS);
  }
}
