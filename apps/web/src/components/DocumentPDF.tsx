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
      return <Text key={index} style={styles.paragraph}>• {text}</Text>;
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

interface DocumentPDFProps {
  editorState: EditorRoot;
  title: string;
  watermark?: string;
}

export function DocumentPDF({ editorState, title, watermark }: DocumentPDFProps) {
  const root = editorState.root;
  const children = root?.children ?? [];

  // Recursively flatten list nodes into listitem leaves, then split into
  // sections at page-break nodes. Each section becomes its own <Page>.
  function flattenNode(node: Node): Node[] {
    if (node.type === 'list' && node.children) {
      return node.children.flatMap(flattenNode);
    }
    return [node];
  }

  const flat = children.flatMap(flattenNode);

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
