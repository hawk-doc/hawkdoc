import { liftBlock } from './liftBlock';

/** Stores an image and resolves to the URL it is served from */
export type StoreImage = (file: File) => Promise<string>;

export interface EmbeddedImagesResult {
  html: string;
  /** How many images the document embeds */
  total: number;
  /** How many of them could not be stored, and were left out */
  skipped: number;
  /** Why the first one was left out */
  reason: string | null;
}

const MAX_PARALLEL_UPLOADS = 4;

/**
 * Stores the images mammoth inlined as base64 and points the HTML at their
 * URLs, since image nodes hold URLs only. An image that can't be stored is
 * left out rather than failing the whole import.
 */
export async function storeEmbeddedImages(html: string, store: StoreImage): Promise<EmbeddedImagesResult> {
  if (!html.includes('data:')) return { html, total: 0, skipped: 0, reason: null };
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const images = [...doc.body.querySelectorAll<HTMLImageElement>('img[src^="data:"]')];
  if (images.length === 0) return { html, total: 0, skipped: 0, reason: null };

  // A logo repeated through the document is stored once
  const bySource = new Map<string, HTMLImageElement[]>();
  for (const image of images) {
    const source = image.getAttribute('src') ?? '';
    bySource.set(source, [...(bySource.get(source) ?? []), image]);
  }

  let skipped = 0;
  let reason: string | null = null;
  const queue = [...bySource].entries();
  const worker = async () => {
    // Workers share the iterator, so each image is taken once
    for (const [index, [source, uses]] of queue) {
      try {
        const url = await store(dataUriToFile(source, `image-${index + 1}`));
        for (const image of uses) {
          image.setAttribute('src', url);
          // Images are blocks in the editor, though a table cell can hold one
          liftBlock(image, 'td, th');
        }
      } catch (err) {
        for (const image of uses) image.remove();
        skipped += uses.length;
        reason ??= err instanceof Error ? err.message : 'Image upload failed';
      }
    }
  };
  await Promise.all(Array.from({ length: MAX_PARALLEL_UPLOADS }, worker));

  return { html: doc.body.innerHTML, total: images.length, skipped, reason };
}

function dataUriToFile(uri: string, name: string): File {
  const match = /^data:([^;,]+);base64,(.*)$/s.exec(uri);
  if (!match) throw new Error('Unreadable image');
  const [, type, base64] = match;
  const bytes = Uint8Array.from(atob(base64), (char) => char.charCodeAt(0));
  return new File([bytes], name, { type });
}
