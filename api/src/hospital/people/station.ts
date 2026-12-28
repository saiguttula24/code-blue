import type { Person } from '../../contract';
import type { Task } from '../kernel/task';
import type { Patient } from './patient';

/** Where people get something done */
export type Desk = 'check-in' | 'doctors' | 'lab' | 'pharmacy';

/** Desks, rooms or chairs where one person after the other is served, with a line in front of them */
export interface Station {
  readonly servesAt: Desk;
  readonly waitsAt: Person['at'];
  /** The next one is the first */
  readonly line: readonly Patient[];
  /** Who is at which desk, in which room or on which chair */
  readonly spots: readonly (Patient | undefined)[];
  /** The share of the usual time that everything takes. With a long line everybody hurries. */
  readonly pace: number;
  /** Queues up until a spot is free, and returns its number */
  enter(patient: Patient): Task<number>;
  leave(patient: Patient): void;
}

const LONG_LINE = 4;
const IN_A_HURRY = 0.25;

export function createStation(servesAt: Desk, size: number, waitsAt: Person['at'] = servesAt): Station {
  const line: Patient[] = [];
  const spots: (Patient | undefined)[] = Array.from({ length: size }, () => undefined);
  const calls = new Map<Patient, () => void>();

  function callNext(): void {
    const free = spots.indexOf(undefined);
    const next = line[0];
    if (free < 0 || !next) return;
    line.shift();
    spots[free] = next;
    calls.get(next)?.();
    calls.delete(next);
  }

  return {
    servesAt,
    waitsAt,
    line,
    spots,
    get pace() {
      return line.length > LONG_LINE ? IN_A_HURRY : 1;
    },
    *enter(patient) {
      yield (goOn, clock) => {
        line.push(patient);
        calls.set(patient, () => clock.after(0, goOn));
        callNext();
        // Nobody who is here goes away
        return () => {};
      };
      return spots.indexOf(patient);
    },
    leave(patient) {
      spots[spots.indexOf(patient)] = undefined;
      callNext();
    },
  };
}
