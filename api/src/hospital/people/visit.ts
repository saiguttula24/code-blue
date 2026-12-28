import type { Clock } from '../kernel/clock';
import type { Random } from '../kernel/random';
import { sleep, start, type Task } from '../kernel/task';
import type { Network } from '../network/network';
import type { Answer, Input, Question, Target } from '../network/requests';
import type { Floor } from './floor';
import type { Patient } from './patient';

/** How long things usually take, in milliseconds. Care is short in a miniature. */
const USUAL = {
  arrive: 1200,
  walk: 900,
  sign: 1500,
  rest: 4500,
  sitDown: 700,
  talk: [4000, 5400],
  giveBlood: 2000,
  ask: 500,
  pack: 1700,
  leave: 1400,
} as const;

/** After so many milliseconds people have waited for something much longer than usual */
const LATE = { checkIn: 5000, doctor: 10_000, chart: 2500, saving: 2500, chair: 5000, result: 2500, medicine: 5000 };

/** People are more patient than programs */
const PATIENCE = 8000;
const PAUSE = 1000;

/** The way of a person through the hospital, from door to door */
export function createVisit(clock: Clock, random: Random, network: Network, floor: Floor): (me: Patient) => Task {
  const { desks, rooms, chairs, counters, stay, getServed, succeeds, finish } = floor;
  let finishedVisits = new Set<number>();

  function* visit(me: Patient): Task {
    yield* stay(me, 'entrance', sleep(USUAL.arrive));
    yield* checkIn(me);
    yield* seeDoctor(me);
    if (me.needsLab) yield* giveSample(me);
    yield* getMedicine(me);
    yield* stay(me, 'exit', sleep(USUAL.leave));
  }

  function* checkIn(me: Patient): Task {
    const { name, born } = me;
    yield* stay(me, 'check-in', sleep(USUAL.walk));
    expect(me, LATE.checkIn);
    yield* getServed(me, desks, function* (spot) {
      const desk = `desk-${spot + 1}`;
      yield* sleep(USUAL.sign * desks.pace);
      me.file = yield* ask(desk, 'front-desk', 'checkIn', { desk, name, born });
    });
    finish(me, 'check-in');
  }

  function* seeDoctor(me: Patient): Task {
    expect(me, LATE.doctor);
    yield* stay(me, 'waiting-room', sleep(USUAL.rest * rooms.pace));
    yield* getServed(me, rooms, function* (spot) {
      const room = `room-${spot + 1}`;
      me.lateAt = Math.min(me.lateAt, clock.now + LATE.chart);
      yield* sleep(USUAL.sitDown);
      yield* ask(room, 'rooms', 'openChart', { room, ...me.file });
      yield* talk(me, room);
      yield* save(me, room);
    });
    finish(me, 'doctors');
  }

  /** The chart on the screen is refreshed all the time. When it disappears, doctor and patient have to start again. */
  function* talk(me: Patient, room: string): Task {
    expect(me, Infinity);
    const end = clock.now + random.between(...USUAL.talk) * rooms.pace;
    while (clock.now < end) {
      yield* sleep(Math.min(1000, end - clock.now));
      yield* ask(room, 'rooms', 'refreshChart', me.file);
    }
  }

  function* save(me: Patient, room: string): Task {
    const { file, needsLab, medicine } = me;
    expect(me, LATE.saving);
    while (!(yield* succeeds(me, 'doctors', ask(room, 'rooms', 'saveVisit', { room, ...file, needsLab, medicine })))) yield* sleep(PAUSE);
  }

  function* giveSample(me: Patient): Task {
    const { visit } = me.file;
    yield* stay(me, 'lab', sleep(USUAL.walk));
    expect(me, LATE.chair);
    yield* getServed(me, chairs, function* (spot) {
      const chair = `chair-${spot + 1}`;
      yield* sleep(USUAL.giveBlood * chairs.pace);
      yield* ask(chair, 'lab', 'testSample', { chair, visit });
    });
    expect(me, LATE.result);
    yield* stay(me, 'lab', untilFinished(visit));
    finish(me, 'lab');
  }

  function* untilFinished(visit: number): Task {
    while (!finishedVisits.has(visit)) yield* sleep(150);
  }

  /** The screen in the lab shows whose results are there */
  function* refreshScreen(): Task {
    for (;;) {
      yield* sleep(600);
      const waiting = floor.whoIsAt('lab').map(({ file }) => file.visit);
      if (waiting.length === 0) continue;
      start(clock, ask('screen', 'lab', 'finishedSince', Math.min(...waiting)), (answer) => {
        if ('value' in answer) finishedVisits = new Set(answer.value);
      });
    }
  }

  function* getMedicine(me: Patient): Task {
    const { visit } = me.file;
    yield* stay(me, 'pharmacy', sleep(USUAL.walk));
    expect(me, LATE.medicine);
    yield* getServed(me, counters, function* (spot) {
      const counter = `counter-${spot + 1}`;
      yield* sleep(USUAL.ask * counters.pace);
      yield* ask(counter, 'pharmacy', 'handOut', { counter, visit });
      expect(me, Infinity);
      yield* sleep(USUAL.pack * counters.pace);
    });
    finish(me, 'pharmacy');
  }

  function expect(me: Patient, patience: number): void {
    me.since = clock.now;
    me.lateAt = clock.now + patience;
  }

  function ask<T extends Target, Q extends Question<T>>(device: string, to: T, question: Q, input: Input<T, Q>): Task<Answer<T, Q>> {
    return network.ask({ name: device, hasCable: true }, to, question, input, PATIENCE);
  }

  start(clock, refreshScreen());
  return visit;
}
