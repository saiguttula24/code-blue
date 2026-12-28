import type { SqlJsStatic } from 'sql.js';
import type { Break, Hospital } from '../contract';
import { findVariant } from './faults';
import { changeSomethingHarmless, changeThingsAllDay } from './faults/harmless';
import { buildHouse } from './house';
import { start } from './kernel/task';
import type { Store } from './records/store';
import { SERVICES } from './services';
import { useTool } from './tools';
import { checkHouse } from './watch/check';
import { describeProgram } from './watch/watch';

const LONGEST_MESSAGE = 200;
const SHOWN_LINES = 30;

/** SQLite has memory of its own, which nobody would give back when a hospital is not needed any more */
const abandoned = new FinalizationRegistry<Store>((store) => store.close());

export function openHospital({ seed, sqlite }: { seed: number; sqlite: SqlJsStatic }): Hospital {
  const house = buildHouse(seed, sqlite);
  const { clock, people, watch, programs } = house;
  start(clock, changeThingsAllDay(house));

  const hospital: Hospital = {
    run: clock.run,
    break(...breaks: Break[]) {
      const variants = breaks.map(findVariant);
      watch.forgetAffected();
      // What is broken already stays as it is
      for (const variant of variants) if (!variant.isLeft(house)) variant.turn(house);
      changeSomethingHarmless(house);
    },
    use: (call, done) => useTool(house, call, done),
    check: () => checkHouse(house),
    snapshot: () => ({
      now: clock.now,
      people: people.everybody().map(({ id, at, state, spot, isLate }) => ({ id, at, state, spot, isLate })),
      outside: people.outside,
      places: watch.places,
      services: watch.services,
      alarms: watch.alarms,
      pulse: watch.pulse,
      beats: people.beats,
      treated: people.treated,
      affected: watch.affected,
    }),
    look(service) {
      const { settings, log } = programs[service];
      return {
        ...describeProgram(programs[service]),
        about: SERVICES[service].about,
        settings: Array.from(settings, ([name, { value }]) => ({ name, value })),
        log: log.lines.slice(-SHOWN_LINES),
      };
    },
    leaveMessage(text) {
      const line = text.replace(/\s+/g, ' ').trim().slice(0, LONGEST_MESSAGE);
      if (line) programs['front-desk'].log.warning(`Somebody typed at kiosk-1: "${line}"`);
    },
  };
  abandoned.register(hospital, house.records.store);
  return hospital;
}
