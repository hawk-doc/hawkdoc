import type { LexicalEditor } from 'lexical';
import { $getRoot, $insertNodes, $createParagraphNode } from 'lexical';
import type { EmbeddedImagesResult, StoreImage } from './docx/embeddedImages';

// mammoth carries a zip reader and an XML parser, so it loads on demand.
function importDocxReader() {
  return Promise.all([import('./docx/import'), import('./docx/embeddedImages')])
    .then(([reader, images]) => ({ ...reader, ...images }));
}

let readerPromise: ReturnType<typeof importDocxReader> | null = null;

function loadDocxReader(): ReturnType<typeof importDocxReader> {
  readerPromise ??= importDocxReader().catch((err: unknown) => {
    readerPromise = null;
    throw err;
  });
  return readerPromise;
}

/** Start fetching the reader on signs of intent (hovering Import) */
export function preloadDocxImport(): void {
  loadDocxReader().catch(() => { /* retried by importDocx */ });
}

/**
 * Replaces the document's contents with a Word file's, storing its images
 * through `storeImage`. Reports the images that had to be left out.
 */
export async function importDocx(
  editor: LexicalEditor,
  file: File,
  storeImage: StoreImage,
): Promise<Omit<EmbeddedImagesResult, 'html'>> {
  const { docxToHtml, storeEmbeddedImages } = await loadDocxReader();
  const { html, ...images } = await storeEmbeddedImages(await docxToHtml(file), storeImage);

  // $generateNodesFromDOM needs the editor's registered nodes, so it runs
  // inside an update rather than on a detached document
  const { $generateNodesFromDOM } = await import('@lexical/html');

  await new Promise<void>((resolve, reject) => {
    editor.update(
      () => {
        try {
          const dom = new DOMParser().parseFromString(html, 'text/html');
          const nodes = $generateNodesFromDOM(editor, dom);
          const root = $getRoot();
          root.clear();
          root.select();
          $insertNodes(nodes);
          // A document that ends on a non-editable block leaves nowhere to type
          if (root.getLastChild()?.getType() !== 'paragraph') {
            root.append($createParagraphNode());
          }
          resolve();
        } catch (err) {
          reject(err instanceof Error ? err : new Error(String(err)));
        }
      },
      { tag: 'docx-import' },
    );
  });
  return images;
}
