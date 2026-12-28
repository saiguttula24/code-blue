import type { Task } from '../kernel/task';
import type { SignedIn } from './asking';
import type { Log } from './log';
import type { Answer, Badge, Input, OwnQuestions, Target } from './requests';
import type { Setting } from './settings';

/** What makes a program special. What all programs have in common is in `program.ts`. */
export interface Blueprint<T extends Target, Code> {
  name: string;
  address: string;
  /** Milliseconds for one way through the network */
  distance?: number;
  /** All that were ever built, the oldest first */
  releases: Release<Code>[];
  /** The version that runs when the hospital opens */
  version: string;
  settings?: Record<string, Setting>;
  /** Megabytes that it needs at least */
  memory?: number;
  /** Is called at every start. What it keeps in variables is gone after the next one. */
  serve(my: My<Code>): Handlers<T>;
}

/** Another release is other code or other data */
export interface Release<Code> {
  version: string;
  /** What its authors say about it */
  title: string;
  code: Code;
}

/** For every question the work, and how the log says that it did not work out */
export type Handlers<T extends Target> = {
  [Q in keyof OwnQuestions[T]]: {
    failure(input: Input<T, Q>): string;
    work(input: Input<T, Q>, sender: string): Task<Answer<T, Q>>;
  };
};

/** What the code of a program works with */
export interface My<Code> {
  readonly name: string;
  /** Code and data of the release that has started */
  readonly code: Code;
  readonly log: Log;
  setting(name: string): string;
  /** What the own clock shows. It can be wrong. */
  time(): number;
  /** Uses the processor. That takes longer with many requests at once, or with a full memory. */
  work(ms: number): Task;
  /** Keeps one more thing in memory. A setting says how many of them there can be, and then the oldest one makes room. */
  remember(setting: string, megabytes: number): void;
  /** Gets a badge for an employee, or for the program itself */
  signIn(who: string): Task<SignedIn>;
  withBadge(badge: Badge): SignedIn;
  /** A part that runs all the time. When it crashes, it starts again after a moment. */
  always(part: string, work: () => Task): void;
}
