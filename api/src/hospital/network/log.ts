import type { LogLine } from '../../contract';
import type { Clock } from '../kernel/clock';

export interface Log {
  /** The newest one is the last */
  readonly lines: readonly LogLine[];
  info(text: string): void;
  warning(text: string): void;
  error(text: string): void;
}

const MOST_LINES = 300;

export function createLog(clock: Clock): Log {
  const lines: LogLine[] = [];
  const write = (level: LogLine['level']) => (text: string) => {
    lines.push({ at: clock.now, level, text });
    if (lines.length > MOST_LINES) lines.shift();
  };
  return { lines, info: write('info'), warning: write('warning'), error: write('error') };
}
