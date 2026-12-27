import { useEffect } from 'react';
import { useLexicalComposerContext } from '@lexical/react/LexicalComposerContext';
import { registerListIndentation } from '../lib/listIndent';

/** Tab and Shift+Tab change the level of list items. */
export function ListIndentPlugin() {
  const [editor] = useLexicalComposerContext();
  useEffect(() => registerListIndentation(editor), [editor]);
  return null;
}
