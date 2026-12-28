import type { ServiceName } from '../../contract';
import type { House } from '../house';
import { sleep, type Task } from '../kernel/task';
import { findCauses } from './index';

/** A change that hurts nobody. The engineer cannot know that, and has to tell it apart from the one that does. */
interface Harmless {
  at: ServiceName;
  isPossible(house: House): boolean;
  turn(house: House): void;
}

const release = (at: ServiceName, who: string, version: string): Harmless => ({
  at,
  // Nobody brings back a release that somebody else has sent away
  isPossible: ({ journal }) => !journal.changes.some(({ what }) => what.startsWith(`${at}: release ${version} `)),
  turn: ({ programs }) => programs[at].install(who, version),
});

const backAndForth = (at: ServiceName, who: string, setting: string, one: string, other: string): Harmless => ({
  at,
  // Not when somebody has just done it, and not when a break has turned the same setting
  isPossible({ programs, journal }) {
    return !journal.changes.at(-1)?.what.includes(setting) && [one, other].includes(programs[at].setting(setting));
  },
  turn: ({ programs }) => programs[at].change(who, setting, programs[at].setting(setting) === one ? other : one),
});

const HARMLESS: Harmless[] = [
  release('rooms', 'm.weber', '4.2'),
  release('messages', 't.okada', '1.8'),
  release('badges', 's.haas', '3.2'),
  release('records', 'd.ortiz', '9.5'),
  backAndForth('rooms', 'a.kovacs', 'keep-charts', '15', '10'),
  backAndForth('lab', 'p.lindgren', 'requests-at-once', '8', '10'),
  backAndForth('pharmacy', 'c.mwangi', 'label-language', 'English', 'both'),
];

/** Keeps away from programs that are broken: a new release, for example, would start one that was switched off */
export function changeSomethingHarmless(house: House): void {
  const broken = findCauses(house).map(({ at }) => at);
  const possible = HARMLESS.filter(({ at, isPossible }) => !broken.includes(at) && isPossible(house));
  if (possible.length > 0) house.random.pick(possible).turn(house);
}

const JUST_NOW = 20_000;

/** Every minute somebody changes something. During an alarm, or right after another change, everybody keeps their hands off. */
export function* changeThingsAllDay(house: House): Task {
  const { clock, random, watch, journal } = house;
  for (;;) {
    yield* sleep(random.between(40_000, 70_000));
    const last = journal.changes.at(-1)?.at ?? 0;
    if (watch.alarms.length === 0 && clock.now - last > JUST_NOW) changeSomethingHarmless(house);
  }
}
