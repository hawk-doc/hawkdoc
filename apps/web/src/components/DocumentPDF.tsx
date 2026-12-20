import {
  Document,
  Page,
  Text,
  View,
  Image,
  StyleSheet,
} from '@react-pdf/renderer';

const styles = StyleSheet.create({
  page: {
    padding: 60,
    fontFamily: 'Helvetica',
    fontSize: 12,
    lineHeight: 1.6,
    color: '#37352f',
  },
  title: {
    fontSize: 24,
    fontFamily: 'Helvetica-Bold',
    marginBottom: 24,
    color: '#37352f',
  },
  h1: {
    fontSize: 20,
    fontFamily: 'Helvetica-Bold',
    marginTop: 16,
    marginBottom: 8,
  },
  h2: {
    fontSize: 16,
    fontFamily: 'Helvetica-Bold',
    marginTop: 12,
    marginBottom: 6,
  },
  h3: {
    fontSize: 13,
    fontFamily: 'Helvetica-Bold',
    marginTop: 10,
    marginBottom: 4,
  },
  paragraph: {
    marginBottom: 6,
  },
  code: {
    fontFamily: 'Courier',
    fontSize: 10,
    lineHeight: 1.4,
    backgroundColor: '#f6f6f4',
    padding: '6pt 8pt',
    marginVertical: 6,
  },
  divider: {
    borderBottom: '1pt solid #d0d0d0',
    marginVertical: 10,
  },
  table: {
    display: 'flex',
    flexDirection: 'column',
    marginVertical: 8,
    borderTop: '1pt solid #d0d0d0',
    borderLeft: '1pt solid #d0d0d0',
  },
  tableRow: {
    display: 'flex',
    flexDirection: 'row',
  },
  tableCell: {
    flex: 1,
    borderRight: '1pt solid #d0d0d0',
    borderBottom: '1pt solid #d0d0d0',
    padding: '4pt 6pt',
    fontSize: 11,
  },
  tableCellHeader: {
    flex: 1,
    borderRight: '1pt solid #d0d0d0',
    borderBottom: '1pt solid #d0d0d0',
    padding: '4pt 6pt',
    fontSize: 11,
    backgroundColor: '#f1f3f4',
    fontFamily: 'Helvetica-Bold',
  },
  watermark: {
    position: 'absolute',
    top: '45%',
    left: '10%',
    right: '10%',
    fontSize: 48,
    color: '#e0e0e0',
    textAlign: 'center',
    transform: 'rotate(-30deg)',
    fontFamily: 'Helvetica-Bold',
  },
});

interface Node {
  type: string;
  tag?: string;
  children?: Node[];
  text?: string;
  format?: number;
  src?: string;
  alt?: string;
  variableName?: string;
  headerState?: number;
  listType?: string;
  start?: number;
  checked?: boolean;
  /** Set on flattened list items: the bullet, number or checkbox to print */
  marker?: string;
  /** Set on flattened list items: how deeply the item is nested (0 = top level) */
  depth?: number;
}

export interface EditorRoot {
  root: { children: Node[] };
}

function extractText(node: Node): string {
  // Plain text, code-highlight tokens and tabs all serialise their own text
  if (typeof node.text === 'string') return node.text;
  // Shift+Enter in prose, and every line end inside a code block
  if (node.type === 'linebreak') return '\n';
  if (node.type === 'template-variable') return `{{${node.variableName ?? ''}}}`;
  if (node.children) return node.children.map(extractText).join('');
  return '';
}

function renderTableCell(cell: Node, index: number): React.ReactElement {
  const isHeader = (cell.headerState ?? 0) > 0;
  return (
    <View key={index} style={isHeader ? styles.tableCellHeader : styles.tableCell}>
      <Text>{extractText(cell)}</Text>
    </View>
  );
}

function renderTableRow(row: Node, index: number): React.ReactElement {
  return (
    <View key={index} style={styles.tableRow}>
      {(row.children ?? []).map((cell, ci) => renderTableCell(cell, ci))}
    </View>
  );
}

function renderNode(node: Node, index: number): React.ReactElement | null {
  if (node.type === 'table') {
    return (
      <View key={index} style={styles.table}>
        {(node.children ?? []).map((row, ri) => renderTableRow(row, ri))}
      </View>
    );
  }

  if (node.type === 'horizontalrule') {
    return <View key={index} style={styles.divider} />;
  }

  if (node.type === 'image') {
    if (!node.src) return null;
    return (
      <Image
        key={index}
        src={node.src}
        style={{ maxWidth: '100%', marginVertical: 8 }}
      />
    );
  }

  const text = extractText(node);
  if (!text.trim()) return null;

  switch (node.type) {
    case 'heading': {
      const tag = node.tag ?? 'h1';
      const style =
        tag === 'h1' ? styles.h1 : tag === 'h2' ? styles.h2 : styles.h3;
      return <Text key={index} style={style}>{text}</Text>;
    }
    case 'paragraph':
      return <Text key={index} style={styles.paragraph}>{text}</Text>;
    case 'listitem':
      return (
        <Text key={index} style={{ ...styles.paragraph, marginLeft: (node.depth ?? 0) * 16 }}>
          {node.marker ?? '•'} {text}
        </Text>
      );
    case 'code':
      return <Text key={index} style={styles.code}>{text}</Text>;
    case 'quote':
      return (
        <View key={index} style={{ borderLeft: '3pt solid #ccc', paddingLeft: 8, marginVertical: 4 }}>
          <Text style={{ ...styles.paragraph, color: '#888' }}>{text}</Text>
        </View>
      );
    default:
      return null;
  }
}

function listMarker(list: Node, item: Node, number: number): string {
  if (list.listType === 'number') return `${number}.`;
  // Standard PDF fonts have no ballot-box glyphs
  if (list.listType === 'check') return item.checked ? '[x]' : '[ ]';
  return '•';
}

/**
 * Turns a list into one listitem per line. A nested list arrives as a child
 * of a list item, so it is pulled out into its own, deeper items instead of
 * being merged into the parent item's text.
 */
function flattenList(list: Node, depth: number): Node[] {
  let number = list.start ?? 1;
  return (list.children ?? []).flatMap((item) => {
    const own = (item.children ?? []).filter((c) => c.type !== 'list');
    const nested = (item.children ?? []).filter((c) => c.type === 'list');
    const items: Node[] = [];
    if (own.length > 0) {
      items.push({ ...item, children: own, marker: listMarker(list, item, number), depth });
      number += 1;
    }
    for (const child of nested) items.push(...flattenList(child, depth + 1));
    return items;
  });
}

interface DocumentPDFProps {
  editorState: EditorRoot;
  title: string;
  watermark?: string;
}

export function DocumentPDF({ editorState, title, watermark }: DocumentPDFProps) {
  const root = editorState.root;
  const children = root?.children ?? [];

  // Flatten list nodes into listitem leaves (with their marker and depth),
  // then split into sections at page-break nodes. Each section becomes its
  // own <Page>.
  const flat = children.flatMap((node) =>
    node.type === 'list' ? flattenList(node, 0) : [node],
  );

  const rawSections: Node[][] = [[]];
  for (const node of flat) {
    if (node.type === 'page-break') {
      rawSections.push([]);
    } else {
      rawSections[rawSections.length - 1].push(node);
    }
  }

  // Remove empty sections (leading, trailing, or consecutive page-breaks).
  // Always keep at least one section so the document has at least one page.
  const filtered = rawSections.filter((s) => s.length > 0);
  const sections: Node[][] = filtered.length > 0 ? filtered : [[]];

  return (
    <Document>
      {sections.map((section, si) => (
        <Page key={si} size="A4" style={styles.page}>
          {watermark && (
            <Text style={styles.watermark} fixed>
              {watermark}
            </Text>
          )}
          {si === 0 && <Text style={styles.title}>{title}</Text>}
          {section.map((node, i) => renderNode(node, i))}
        </Page>
      ))}
    </Document>
  );
}
