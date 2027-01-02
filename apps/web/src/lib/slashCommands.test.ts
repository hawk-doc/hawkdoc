import { describe, expect, it } from 'vitest';
import { filterSlashCommands } from './slashCommands';

const COMMANDS = [
  { id: 'h1', label: 'Heading 1', keywords: ['title'] },
  { id: 'numbered', label: 'Numbered List', keywords: ['ol', 'ordered list'] },
  { id: 'table', label: 'Table', keywords: ['grid'] },
  { id: 'divider', label: 'Divider', keywords: ['hr', 'horizontal rule'] },
  { id: 'template-variable', label: 'Template Variable' },
];

const ids = (query: string) => filterSlashCommands(COMMANDS, query).map((cmd) => cmd.id);

describe('filterSlashCommands', () => {
  it('returns every command in order for an empty query', () => {
    expect(ids('')).toEqual(COMMANDS.map((cmd) => cmd.id));
  });

  it('matches any part of the label or id', () => {
    expect(ids('list')).toEqual(['numbered']);
    expect(ids('h1')).toEqual(['h1']);
  });

  it('matches the start of a keyword, in any letter case', () => {
    expect(ids('hr')).toEqual(['divider']);
    expect(ids('OL')).toEqual(['numbered']);
    expect(ids('horiz')).toEqual(['divider']);
  });

  it('does not match the middle of a keyword', () => {
    expect(ids('rule')).toEqual([]);
  });

  it('puts name matches before keyword matches', () => {
    expect(ids('t')).toEqual(['numbered', 'table', 'template-variable', 'h1']);
  });

  it('returns nothing when no name or keyword matches', () => {
    expect(ids('usr')).toEqual([]);
  });
});
