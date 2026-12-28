import type { Task } from './task';

/** A limited number of places, such as the connections of a database. Whoever comes first gets the next free one. */
export interface Pool {
  readonly size: number;
  readonly busy: number;
  readonly waiting: number;
  /** Waits for a place, does the work, and leaves again */
  use<T>(work: Task<T>): Task<T>;
}

export function createPool(size: () => number): Pool {
  const queue: (() => void)[] = [];
  let busy = 0;

  function* enter(): Task {
    if (busy < size()) {
      busy++;
      return;
    }
    let isIn = false;
    yield (goOn, clock) => {
      const letIn = () => {
        isIn = true;
        busy++;
        clock.after(0, goOn);
      };
      queue.push(letIn);
      return () => {
        if (isIn) leave();
        else queue.splice(queue.indexOf(letIn), 1);
      };
    };
  }

  function leave(): void {
    busy--;
    // More than one can enter when the pool has grown in the meantime
    while (busy < size() && queue.length > 0) queue.shift()?.();
  }

  return {
    get size() {
      return size();
    },
    get busy() {
      return busy;
    },
    get waiting() {
      return queue.length;
    },
    *use(work) {
      yield* enter();
      try {
        return yield* work;
      } finally {
        leave();
      }
    },
  };
}
