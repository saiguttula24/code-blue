import type { ServiceView } from '../../contract';
import type { Clock } from '../kernel/clock';
import { createProcessor } from '../kernel/processor';
import { interruptible, sleep, start, type Task } from '../kernel/task';
import type { Log } from './log';
import { Unreachable } from './network';
import { messageOf } from './words';

/** A program as its machine sees it: it starts, uses the processor and the memory, crashes, and starts again */
export interface Process {
  readonly state: ServiceView['state'];
  readonly startedAt: number;
  /** When it, or one of its parts, has crashed */
  readonly crashes: readonly number[];
  /** Megabytes */
  readonly memory: { readonly used: number; readonly limit: number };
  /** Uses the processor. That takes longer with many requests at once, or with a full memory. */
  work(ms: number): Task;
  /** Keeps one more thing in memory. When there are as many as allowed, the oldest one makes room for it. */
  remember(what: string, most: number, megabytes: number): void;
  /** Works for somebody who waits. If the process ends before that is done, they get an error. */
  serve<T>(work: Task<T>): Task<T>;
  /** A part that runs all the time. When it crashes, it starts again after a moment. */
  always(part: string, work: () => Task): void;
  restart(): void;
  stop(): void;
  /** Starts anew without a pause. What is open is finished by the code from before. */
  renew(): void;
}

/** Milliseconds */
export const START_TIME = 900;
/** After every crash in a row it waits longer, like most systems that look after programs */
const SHORTEST_PAUSE = 1000;
const LONGEST_PAUSE = 6000;
const IN_A_ROW = 30_000;
const MEMORY_LIMIT = 1024;

/** `begin` runs at every start. `since` is below zero for a program that was there before the hospital opened. */
export function createProcess(name: string, clock: Clock, log: Log, leastMemory: number, since: number, begin: () => void): Process {
  const processor = createProcessor(clock);
  const crashes: number[] = [];
  /** How many things of each kind are in memory */
  const remembered = new Map<string, number>();
  /** How to interrupt everybody who waits, and how to stop every part */
  const waiting = new Set<(error: Error) => void>();
  const parts = new Set<() => void>();
  /** Calls off a start that is planned */
  let forgetStart = () => {};
  let state: Process['state'] = 'running';
  let startedAt = since;
  let used = leastMemory;

  function renew(): void {
    forgetStart();
    stopParts();
    remembered.clear();
    used = leastMemory;
    state = 'running';
    startedAt = clock.now;
    log.info('Started');
    begin();
  }

  function end(next: Process['state']): void {
    forgetStart();
    stopParts();
    used = 0;
    state = next;
    for (const interrupt of [...waiting]) interrupt(new Unreachable(`${name} closed the connection`));
  }

  function stopParts(): void {
    for (const stop of parts) stop();
    parts.clear();
  }

  function restart(): void {
    end('starting');
    forgetStart = clock.after(START_TIME, renew);
  }

  function crashIfFull(): void {
    if (used <= MEMORY_LIMIT) return;
    log.error(`Crashed: out of memory, all ${MEMORY_LIMIT} MB are used`);
    end('crashed');
    forgetStart = clock.after(pauseAfterCrash(), restart);
  }

  function pauseAfterCrash(): number {
    crashes.push(clock.now);
    const inARow = crashes.filter((at) => at > clock.now - IN_A_ROW).length;
    return Math.min(LONGEST_PAUSE, SHORTEST_PAUSE * 2 ** (inARow - 1));
  }

  function* repeat(part: string, work: () => Task): Task {
    for (;;) {
      try {
        yield* work();
      } catch (error) {
        log.error(`${part} crashed: ${messageOf(error)}`);
        yield* sleep(pauseAfterCrash());
      }
    }
  }

  /** When less than a fifth of the memory is left, the program is busy looking for space */
  const slowness = () => Math.max(1, 0.2 / Math.max(0.01, 1 - used / MEMORY_LIMIT));

  return {
    crashes,
    get state() {
      return state;
    },
    get startedAt() {
      return startedAt;
    },
    get memory() {
      return { used, limit: MEMORY_LIMIT };
    },
    work: (ms) => processor.work(ms * slowness()),
    remember(what, most, megabytes) {
      const count = remembered.get(what) ?? 0;
      if (count >= most) return;
      remembered.set(what, count + 1);
      used += megabytes;
      if (used > MEMORY_LIMIT) clock.after(0, crashIfFull);
    },
    serve: (work) => interruptible(work, (interrupt) => {
      waiting.add(interrupt);
      return () => waiting.delete(interrupt);
    }),
    always: (part, work) => void parts.add(start(clock, repeat(part, work))),
    restart,
    stop: () => end('stopped'),
    renew,
  };
}
