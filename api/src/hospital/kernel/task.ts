import type { Clock } from './clock';

/**
 * Work that takes time, written in the order in which it happens: `yield* sleep(200)` lets 200 milliseconds pass.
 * At every `yield*` it can be stopped from outside. Its `finally` blocks run then as well.
 */
export type Task<T = void> = Generator<Pause, T, void>;

/** What a task waits for. It gets a way to go on, which the clock has to call, and returns how to stop waiting. */
export type Pause = (goOn: () => void, clock: Clock) => () => void;

export type Outcome<T> = { value: T } | { error: unknown };

const nothing = () => {};

/** Starts a task next to everything else, and returns how to stop it. Whoever stops it does not hear about its end. */
export function start<T>(clock: Clock, task: Task<T>, end: (outcome: Outcome<T>) => void = failLoudly): () => void {
  let stopWaiting = clock.after(0, goOn);
  let isStopped = false;

  function goOn(): void {
    if (isStopped) return;
    stopWaiting = nothing;
    let step: IteratorResult<Pause, T>;
    try {
      step = task.next();
    } catch (error) {
      return end({ error });
    }
    if (step.done) end({ value: step.value });
    else stopWaiting = step.value(goOn, clock);
  }

  return () => {
    isStopped = true;
    stopWaiting();
    task.return(undefined as T);
  };
}

function failLoudly(outcome: Outcome<unknown>): void {
  if ('error' in outcome) throw outcome.error;
}

export function* sleep(ms: number): Task {
  yield (goOn, clock) => clock.after(ms, goOn);
}

/**
 * Does the work until it is done, or until somebody interrupts it with an error.
 * `listen` is called when the work begins: it gets the way to interrupt it, and returns what has to happen when it is over.
 */
export function* interruptible<T>(
  work: Task<T>,
  listen: (interrupt: (error: Error) => void, clock: Clock) => () => void,
): Task<T> {
  let outcome: Outcome<T> | undefined;
  yield (goOn, clock) => {
    const stopWork = start(clock, work, end);
    const stopListening = listen((error) => {
      stopWork();
      end({ error });
    }, clock);
    function end(how: Outcome<T>): void {
      stopListening();
      outcome = how;
      goOn();
    }
    return () => {
      stopListening();
      stopWork();
    };
  };
  if (!outcome || 'error' in outcome) throw outcome?.error;
  return outcome.value;
}

/** Does the work, but not longer than this */
export const within = <T>(ms: number, work: Task<T>, tooLate: () => Error): Task<T> =>
  interruptible(work, (interrupt, clock) => clock.after(ms, () => interrupt(tooLate())));
