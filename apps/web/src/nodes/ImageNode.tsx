import {
  DecoratorNode,
  type DOMConversionMap,
  type DOMConversionOutput,
  type DOMExportOutput,
  type LexicalEditor,
  type LexicalNode,
  type NodeKey,
  type SerializedLexicalNode,
} from 'lexical';
import { useLexicalNodeSelection } from '@lexical/react/useLexicalNodeSelection';
import { useDeleteOnSelection } from '../hooks/useDeleteOnSelection';
import { isImportableImageSrc } from '../lib/imageSrc';

interface SerializedImageNode extends SerializedLexicalNode {
  src: string;
  alt: string;
  version: 1;
}

function ImageComponent({ src, alt, nodeKey }: { src: string; alt: string; nodeKey: string }) {
  const [isSelected, setSelected, clearSelection] = useLexicalNodeSelection(nodeKey);
  useDeleteOnSelection(nodeKey, isSelected);

  return (
    <img
      src={src}
      alt={alt}
      draggable={false}
      className={`max-w-full h-auto block my-3 rounded-md cursor-pointer transition-all
        ${isSelected ? 'ring-2 ring-violet-500 ring-offset-2' : 'hover:ring-1 hover:ring-notion-border'}`}
      onClick={(e) => {
        e.stopPropagation();
        if (!e.shiftKey) clearSelection();
        setSelected(true);
      }}
      onError={(e) => {
        const img = e.currentTarget;
        img.style.opacity = '0.4';
        img.style.filter = 'grayscale(1)';
        img.title = 'Image failed to load';
      }}
    />
  );
}

export class ImageNode extends DecoratorNode<JSX.Element> {
  __src: string;
  __alt: string;

  static getType(): string {
    return 'image';
  }

  static clone(node: ImageNode): ImageNode {
    return new ImageNode(node.__src, node.__alt, node.__key);
  }

  constructor(src: string, alt: string, key?: NodeKey) {
    super(key);
    this.__src = src;
    this.__alt = alt;
  }

  static importJSON(serialized: SerializedImageNode): ImageNode {
    return new ImageNode(serialized.src, serialized.alt);
  }

  exportJSON(): SerializedImageNode {
    return {
      type: 'image',
      src: this.__src,
      alt: this.__alt,
      version: 1,
    };
  }

  static importDOM(): DOMConversionMap {
    return {
      img: (domNode: HTMLElement) =>
        isImportableImageSrc(domNode.getAttribute('src'))
          ? { conversion: convertImageElement, priority: 0 }
          : null,
    };
  }

  exportDOM(): DOMExportOutput {
    const element = document.createElement('img');
    element.setAttribute('src', this.__src);
    element.setAttribute('alt', this.__alt);
    return { element };
  }

  createDOM(): HTMLElement {
    return document.createElement('div');
  }

  updateDOM(): false {
    return false;
  }

  isInline(): false {
    return false;
  }

  decorate(_editor: LexicalEditor): JSX.Element {
    return <ImageComponent src={this.__src} alt={this.__alt} nodeKey={this.__key} />;
  }
}

function convertImageElement(domNode: HTMLElement): DOMConversionOutput {
  const src = domNode.getAttribute('src');
  if (!isImportableImageSrc(src)) return { node: null };
  return { node: $createImageNode(src.trim(), domNode.getAttribute('alt') ?? '') };
}

export function $createImageNode(src: string, alt: string): ImageNode {
  return new ImageNode(src, alt);
}

export function $isImageNode(node: LexicalNode | null | undefined): node is ImageNode {
  return node instanceof ImageNode;
}
