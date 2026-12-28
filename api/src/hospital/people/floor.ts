import type { Person } from '../../contract';
import type { Clock } from '../kernel/clock';
import { sleep, type Task } from '../kernel/task';
import type { Patient } from './patient';
import { createStation, type Desk, type Station } from './station';

/** Somebody was helped, or could not be helped */
export interface Moment {
  at: number;
  place: Desk;
  person: number;
  isDone: boolean;
}

export interface Visitor extends Person {
  /** Since when they have waited for the next thing */
  since: number;
  /** The number from the check-in, 0 before it */
  visit: number;
}

/** Knows who is where, and who could be helped */
export interface Floor {
  readonly desks: Station;
  readonly rooms: Station;
  readonly chairs: Station;
  readonly counters: Station;
  /** Is at a place without standing in line, for example on the way to it, until something is over */
  stay(me: Patient, at: Person['at'], until: Task): Task;
  /** Waits for a free spot. Whoever cannot be helped there makes room for the next one and queues up again. */
  getServed(me: Patient, station: Station, work: (spot: number) => Task): Task;
  /** Says whether something has worked, and remembers it if it has not */
  succeeds(me: Patient, place: Desk, work: Task<unknown>): Task<boolean>;
  /** A piece of work is done, and nobody waits for it any more */
  finish(me: Patient, place: Desk): void;
  whoIsAt(at: Person['at']): readonly Patient[];
  everybody(): Visitor[];
  /** The last half minute, the newest one last */
  readonly moments: readonly Moment[];
  /** All finished pieces of work: a check-in, a visit at the doctor, a result, a medicine */
  readonly beats: number;
}

/** People at a desk try twice, and then the next person gets a chance */
const TRIES = 2;
const PAUSE = 1000;
const REMEMBERED = 30_000;

export function createFloor(clock: Clock): Floor {
  const desks = createStation('check-in', 4);
  const rooms = createStation('doctors', 8, 'waiting-room');
  const chairs = createStation('lab', 4);
  const counters = createStation('pharmacy', 4);
  const around = new Map<Person['at'], Patient[]>();
  const moments: Moment[] = [];
  let beats = 0;

  const whoIsAt = (at: Person['at']) => around.get(at) ?? [];

  function note({ id }: Patient, place: Desk, isDone: boolean): void {
    moments.push({ at: clock.now, place, person: id, isDone });
    while (moments[0] && moments[0].at < clock.now - REMEMBERED) moments.shift();
  }

  function* succeeds(me: Patient, place: Desk, work: Task<unknown>): Task<boolean> {
    try {
      yield* work;
      return true;
    } catch {
      note(me, place, false);
      return false;
    }
  }

  const show = (at: Person['at'], state: Person['state'], people: readonly (Patient | undefined)[]): Visitor[] =>
    people.flatMap((one, spot) => {
      if (!one) return [];
      const { id, since, lateAt, file } = one;
      return [{ id, at, state, spot, isLate: clock.now > lateAt, since, visit: file.visit }];
    });

  return {
    desks,
    rooms,
    chairs,
    counters,
    whoIsAt,
    succeeds,
    moments,
    *stay(me, at, until) {
      around.set(at, [...whoIsAt(at), me]);
      yield* until;
      around.set(at, whoIsAt(at).filter((one) => one !== me));
    },
    *getServed(me, station, work) {
      for (;;) {
        const spot = yield* station.enter(me);
        for (let left = TRIES; left > 0; left--) {
          if (yield* succeeds(me, station.servesAt, work(spot))) return station.leave(me);
          yield* sleep(PAUSE);
        }
        station.leave(me);
      }
    },
    finish(me, place) {
      note(me, place, true);
      beats++;
      me.lateAt = Infinity;
    },
    everybody: () => [
      ...show('entrance', 'served', whoIsAt('entrance')),
      ...[desks, rooms, chairs, counters].flatMap(({ waitsAt, servesAt, line, spots }) => [
        ...show(waitsAt, 'waiting', [...line, ...whoIsAt(waitsAt)]),
        ...show(servesAt, 'served', spots),
      ]),
      ...show('exit', 'served', whoIsAt('exit')),
    ],
    get beats() {
      return beats;
    },
  };
}
