import type { Alarm, PlaceView, ServiceName, ServiceView } from '../../contract';
import type { Clock } from '../kernel/clock';
import { sleep, start, type Task } from '../kernel/task';
import type { Program } from '../network/program';
import type { People } from '../people/people';
import { SERVICES } from '../services';
import { feel, PLACES, type Feeling } from './feeling';

/** Looks at the people and the programs twice a second, and raises alarms */
export interface Watch {
  readonly places: PlaceView[];
  readonly services: ServiceView[];
  readonly alarms: Alarm[];
  /** How much of the work that is due gets done, 0 to 100 */
  readonly pulse: number;
  /** People who had to wait much longer than usual since the last break */
  readonly affected: number;
  forgetAffected(): void;
}

const LOOK = 500;
/** An alarm ends when nobody has complained for so many milliseconds */
const CALM = 3000;
const PULSE = 8000;

export function createWatch(clock: Clock, people: People, programs: Record<ServiceName, Program>): Watch {
  const alarms = new Map<string, Alarm & { lastComplaint: number }>();
  const affected = new Set<number>();
  let feelings: Feeling[] = [];
  let services: ServiceView[] = [];
  let pulse = 100;

  function look(): void {
    const everybody = people.everybody();
    for (const { id, isLate } of everybody) if (isLate) affected.add(id);
    services = Object.values(programs).map(describeProgram);
    feelings = PLACES.map((place) => feel(place, everybody, people.moments, clock.now));
    feelings.forEach(raiseAlarm);
    pulse = measurePulse();
  }

  function raiseAlarm({ place, complaint: text }: Feeling): void {
    const alarm = alarms.get(place);
    const since = alarm?.since ?? clock.now;
    if (text) alarms.set(place, { id: place, since, place, text, lastComplaint: clock.now });
    else if (alarm && alarm.lastComplaint <= clock.now - CALM) alarms.delete(place);
  }

  function measurePulse(): number {
    const done = people.moments.filter(({ at, isDone }) => isDone && at > clock.now - PULSE).length;
    const due = done + feelings.reduce((sum, { late, failed }) => sum + late + failed, 0);
    return due === 0 ? 100 : Math.round((100 * done) / due);
  }

  function* watch(): Task {
    for (;;) {
      yield* sleep(LOOK);
      look();
    }
  }

  look();
  start(clock, watch());

  return {
    get places() {
      return [...feelings.map(({ place, state, waiting }) => ({ place, state, waiting })), feelServerRoom(services)];
    },
    get services() {
      return services;
    },
    get alarms() {
      return [...alarms.values()].map(({ id, since, place, text }) => ({ id, since, place, text }));
    },
    get pulse() {
      return pulse;
    },
    get affected() {
      return affected.size;
    },
    forgetAffected: () => affected.clear(),
  };
}

/** Nobody waits in there, but everybody feels it when one of its programs does not do its work */
function feelServerRoom(services: ServiceView[]): PlaceView {
  const here = services.filter(({ name }) => SERVICES[name].place === 'server-room');
  const isDown = here.some(({ state, errors }) => state !== 'running' || errors > 0.9);
  const isSlow = here.some(({ errors, duration }) => errors > 0.1 || duration > 1000);
  return { place: 'server-room', state: isDown ? 'down' : isSlow ? 'slow' : 'fine', waiting: 0 };
}

export const describeProgram = ({ name, process, versions, numbers }: Program): ServiceView => ({
  name: name as ServiceName,
  state: process.state,
  release: versions.at(-1) ?? '',
  ...numbers.summary(),
});
