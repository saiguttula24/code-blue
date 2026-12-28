import type { Clock } from '../kernel/clock';

export interface Finished {
  at: number;
  sender: string;
  /** Milliseconds */
  took: number;
  isDone: boolean;
}

export interface Summary {
  /** In a second */
  requests: number;
  /** The share that failed, 0 to 1 */
  errors: number;
  /** Milliseconds in which 95 of 100 were done */
  duration: number;
}

/** The requests of the last ten seconds */
export interface Numbers {
  add(request: Omit<Finished, 'at'>): void;
  recent(): readonly Finished[];
  summary(): Summary;
}

const RECENT = 10_000;
const TOO_MANY = 10_000;

export function createNumbers(clock: Clock): Numbers {
  let finished: Finished[] = [];

  /** Forgets the older ones */
  function recent(): Finished[] {
    const first = finished.findIndex(({ at }) => at > clock.now - RECENT);
    if (first !== 0) finished = first < 0 ? [] : finished.slice(first);
    return finished;
  }

  return {
    add({ sender, took, isDone }) {
      finished.push({ at: clock.now, sender, took, isDone });
      // Nobody ever asks for the numbers of some programs
      if (finished.length > TOO_MANY) recent();
    },
    recent,
    summary() {
      const requests = recent();
      const took = new Float64Array(requests.length);
      let failed = 0;
      requests.forEach((request, index) => {
        took[index] = request.took;
        if (!request.isDone) failed++;
      });
      took.sort();
      return {
        requests: (requests.length * 1000) / RECENT,
        errors: failed / Math.max(1, requests.length),
        duration: took[Math.ceil(took.length * 0.95) - 1] ?? 0,
      };
    },
  };
}
