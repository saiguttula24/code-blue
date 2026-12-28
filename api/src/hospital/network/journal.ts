import type { Clock } from '../kernel/clock';

export interface Change {
  /** Below zero for changes from before the hospital has opened */
  at: number;
  who: string;
  what: string;
}

/** Who changed what, and what should never have happened */
export interface Journal {
  /** The newest one is the last */
  readonly changes: readonly Change[];
  readonly harm: readonly string[];
  note(who: string, what: string): void;
  noteHarm(what: string): void;
}

export function createJournal(clock: Clock, before: readonly Change[]): Journal {
  const changes = [...before];
  const harm: string[] = [];
  return {
    changes,
    harm,
    note: (who, what) => void changes.push({ at: clock.now, who, what }),
    noteHarm: (what) => void harm.push(what),
  };
}
