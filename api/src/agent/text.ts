export const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);

/** One line without invisible characters, which could hide something from the people who watch */
export const toLine = (value: unknown): string => (typeof value === 'string' || typeof value === 'number' ? String(value) : '').replace(/[\p{C}\s]+/gu, ' ').trim();

/** Ends at a sentence if possible, otherwise at a word */
function shorten(text: string, most: number): string {
  if (text.length <= most) return text;
  const start = text.slice(0, most), end = Math.max(...['. ', '? '].map((mark) => start.lastIndexOf(mark)));
  return end > most / 2 ? start.slice(0, end + 1) : `${start.slice(0, start.lastIndexOf(' '))}…`;
}

/** What the AI writes for people: a sentence with a capital letter and a period, no markdown, no shouting, not too long */
export function toSentence(value: unknown, most: number): string {
  const text = shorten(toLine(value).replace(/[*`]/g, '').replace(/\s*(?:—|\s–\s|;)\s*/g, ', ').replace(/!+/g, '.'), most);
  return text && text.charAt(0).toUpperCase() + text.slice(1) + (/[.?…]$/.test(text) ? '' : '.');
}
