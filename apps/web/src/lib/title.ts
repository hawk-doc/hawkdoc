/**
 * A document title is a single line. Titles saved before the title field
 * stopped accepting line breaks can still contain them, so every title read
 * from storage or the API goes through this.
 */
export function toSingleLineTitle(title: string): string {
  return title.replace(/\r\n|[\r\n]/g, ' ');
}
