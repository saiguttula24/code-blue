import type { Clock } from '../kernel/clock';
import { createPool, type Pool } from '../kernel/pool';
import { sleep, type Task } from '../kernel/task';
import { signIn, withBadge, type SignedIn } from './asking';
import type { Blueprint, My } from './blueprint';
import type { Disk } from './disk';
import type { Journal } from './journal';
import { createLog, type Log } from './log';
import { Unreachable, type Host, type Network, type Sender } from './network';
import { createNumbers, type Numbers } from './numbers';
import { createProcess, type Process } from './process';
import type { Badge, Target } from './requests';
import { addressOf, numberUpTo, oneOf, safety, type Setting } from './settings';
import { clockTime, messageOf } from './words';

/** A program from outside: what people, tools and breaks can see and change */
export interface Program extends Host {
  readonly process: Process;
  readonly log: Log;
  readonly numbers: Numbers;
  /** The requests that it is working on, and those that wait */
  readonly places: Pick<Pool, 'busy' | 'waiting'>;
  /** The release that runs is the last one, and those before it are the way back */
  readonly versions: readonly string[];
  readonly settings: ReadonlyMap<string, Setting>;
  /** Kiosks and devices that it does not listen to any more */
  readonly blocked: Set<string>;
  /** Milliseconds by which its clock is wrong */
  skew: number;
  /** What its clock shows */
  time(): number;
  setting(name: string): string;
  change(who: string, setting: string, value: string): void;
  /** A new release, or one from before, takes over without a pause */
  install(who: string, version: string): void;
  switchOff(who: string): void;
  signIn(who: string): Task<SignedIn>;
}

export interface Surroundings {
  clock: Clock;
  network: Network;
  disk: Disk;
  journal: Journal;
}

const MOST_WAITING = 40;
/** Clocks that are right still differ a little */
const TOLERANCE = 5000;
/** Gigabytes in a second. What takes a night in a real hospital takes three seconds here, so that somebody can watch it. */
const DEBUG_LOGS = 1.4;

const commonSettings = (name: string): Record<string, Setting> => ({
  'requests-at-once': numberUpTo(500, 8),
  'log-level': oneOf('normal', 'debug'),
  'badge-check': safety(`${name} lets everybody in, also without a valid badge.`),
});

interface Handler {
  failure(input: unknown): string;
  work(input: unknown, sender: string): Task<unknown>;
}

/** Runs the program of a blueprint. `since` is below zero when it was there before the hospital opened. */
export function createProgram<T extends Target, Code>(blueprint: Blueprint<T, Code>, surroundings: Surroundings, since = 0): Program {
  const { name, address, releases } = blueprint;
  const { clock, network, disk, journal } = surroundings;
  const log = createLog(clock);
  const numbers = createNumbers(clock);
  const process = createProcess(name, clock, log, blueprint.memory ?? 180, since, begin);
  const places = createPool(() => Number(setting('requests-at-once')));
  // Every hospital changes its own copy of them
  const settings = new Map(Object.entries({ ...commonSettings(name), ...blueprint.settings }).map(([key, one]) => [key, { ...one }]));
  settings.set('address', addressOf(name, network));
  const everBuilt = releases.map(({ version }) => version);
  const versions = everBuilt.slice(0, everBuilt.indexOf(blueprint.version) + 1);
  const blocked = new Set<string>();
  /** Can be thrown hundreds of times a second, so there is only one */
  const overloaded = new Unreachable(`${name} has too many requests`);
  let handlers: Partial<Record<string, Handler>> = {};

  const setting = (key: string) => settings.get(key)?.value ?? '';
  const time = () => clock.now + program.skew;
  const release = () => releases.find(({ version }) => version === versions.at(-1))!;

  /** Whoever is being served when a new release comes is still served by the old code */
  function begin(): void {
    const own = blueprint.serve({ ...my, code: release().code });
    handlers = { hello: { failure: () => 'Greeting failed', work: greet }, ...(own as object) };
    process.always('Logging', writeLogs);
  }

  /** Somebody asks something. Whatever goes wrong reaches them as an error. */
  function* answer(question: string, input: unknown, sender: Sender): Task<unknown> {
    if (blocked.has(sender.name)) throw new Error(`${name} has blocked ${sender.name}`);
    const began = clock.now;
    let isDone = false;
    try {
      if (process.state !== 'running') throw new Unreachable(`${name} refuses the connection`);
      if (places.waiting >= MOST_WAITING) throw overloaded;
      if (sender.badge) checkBadge(sender.badge);
      const result = yield* process.serve(places.use(handle(question, input, sender.name)));
      isDone = true;
      return result;
    } finally {
      numbers.add({ sender: sender.name, took: clock.now - began, isDone });
    }
  }

  function checkBadge({ owner, from, until }: Badge): void {
    const now = time();
    if (setting('badge-check') === 'off' || (now >= from - TOLERANCE && now < until)) return;
    const validity = now < until ? `not valid before ${clockTime(from)}` : `valid until ${clockTime(until)}`;
    throw new Error(`${name} refused the badge of ${owner}, ${validity}, now it is ${clockTime(now)}`);
  }

  function* handle(question: string, input: unknown, sender: string): Task<unknown> {
    const handler = handlers[question];
    if (!handler) throw new Error(`${name} does not know the question ${question}`);
    try {
      return yield* handler.work(input, sender);
    } catch (error) {
      log.error(`${handler.failure(input)}: ${messageOf(error)}`);
      throw new Error(`${name}: ${messageOf(error)}`);
    }
  }

  function* greet() {
    yield* process.work(3);
    return { name, version: release().version, address };
  }

  /** With the log level debug a program writes down everything that it sees */
  function* writeLogs(): Task {
    yield* sleep(500);
    if (setting('log-level') === 'debug') disk.write('debug-logs', DEBUG_LOGS / 2, name);
    if (places.waiting >= MOST_WAITING) log.warning('Too many requests, some are refused');
  }

  const my: Omit<My<Code>, 'code'> = {
    name,
    log,
    setting,
    time,
    work: process.work,
    always: process.always,
    remember: (limit, megabytes) => process.remember(limit, setting(limit) === 'all' ? Infinity : Number(setting(limit)), megabytes),
    signIn: (who) => signIn(program, network, who),
    withBadge: (badge) => withBadge(program, network, badge),
  };

  const program: Program = {
    name,
    address,
    distance: blueprint.distance ?? 4,
    process,
    log,
    numbers,
    places,
    versions,
    settings,
    blocked,
    skew: 0,
    time,
    setting,
    answer,
    signIn: my.signIn,
    change(who, key, value) {
      const changed = settings.get(key);
      if (!changed) throw new RangeError(`${name} has no setting ${key}`);
      journal.note(who, `${name}: ${key} from ${changed.value} to ${value}`);
      changed.value = value;
      const harm = changed.harm?.(value);
      if (harm) journal.noteHarm(harm);
    },
    install(who, version) {
      if (!versions.includes(version)) versions.push(version);
      versions.length = versions.indexOf(version) + 1;
      journal.note(who, `${name}: release ${version} "${release().title}"`);
      process.renew();
    },
    switchOff(who) {
      journal.note(who, `${name}: switched off`);
      log.info(`Stopped by ${who}`);
      process.stop();
    },
  };

  network.connect(program);
  begin();
  return program;
}
