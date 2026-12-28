/** The hospital opens at eight in the morning */
const OPENING = 8 * 3600;

const twoDigits = (number: number) => String(number).padStart(2, '0');

/** 08:03:12 */
export function clockTime(ms: number): string {
  const seconds = (OPENING + Math.floor(ms / 1000)) % 86_400;
  return [seconds / 3600, (seconds / 60) % 60, seconds % 60].map((part) => twoDigits(Math.floor(part))).join(':');
}

/** 40 ms, 1.4 s, 12 s, 3 min, 2 h, 6 days */
export function duration(ms: number): string {
  const seconds = ms / 1000;
  if (seconds < 1) return `${Math.round(ms)} ms`;
  if (seconds < 9.95) return `${seconds.toFixed(1)} s`;
  if (seconds < 120) return `${Math.round(seconds)} s`;
  if (seconds < 7200) return `${Math.round(seconds / 60)} min`;
  return seconds < 172_800 ? `${Math.round(seconds / 3600)} h` : `${Math.round(seconds / 86_400)} days`;
}

export const ago = (ms: number): string => `${duration(ms)} ago`;

/** 1 message, 3 messages */
export const count = (number: number, one: string, more = `${one}s`): string => `${number} ${number === 1 ? one : more}`;

/** SQL as it stands in a log */
export const oneLine = (sql: string): string => sql.trim().replace(/\s+/g, ' ');

export const messageOf = (error: unknown): string => (error instanceof Error ? error.message : String(error));
