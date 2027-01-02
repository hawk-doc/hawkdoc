import type { SlashCommand } from '../interfaces';

type SearchableCommand = Pick<SlashCommand, 'id' | 'label' | 'keywords'>;

/**
 * The commands matching what was typed after the slash, best first: those whose
 * name contains it, then those with another name (`hr`, `ol`) starting with it.
 *
 * Other names match from their start only, so that text which merely begins with
 * a slash, such as a file path, seldom opens the menu.
 */
export function filterSlashCommands<T extends SearchableCommand>(
  commands: readonly T[],
  query: string,
): T[] {
  const q = query.toLowerCase();
  const byName: T[] = [];
  const byKeyword: T[] = [];
  for (const cmd of commands) {
    if (cmd.label.toLowerCase().includes(q) || cmd.id.toLowerCase().includes(q)) {
      byName.push(cmd);
    } else if (cmd.keywords?.some((keyword) => keyword.startsWith(q))) {
      byKeyword.push(cmd);
    }
  }
  return [...byName, ...byKeyword];
}
