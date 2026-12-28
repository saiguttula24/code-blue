import type { Clock } from './clock';
import type { Task } from './task';

/** A processor or a disk. Whoever uses it at the same moment gets the same share, so ten at once take ten times as long. */
export interface Processor {
  work(ms: number): Task;
}

interface Job {
  left: number;
  goOn: () => void;
}

export function createProcessor(clock: Clock): Processor {
  const jobs = new Set<Job>();
  let since = 0;
  let forgetPlan = () => {};

  /** Everybody has got a share of the time that has passed */
  function settle(): void {
    for (const job of jobs) job.left -= (clock.now - since) / jobs.size;
    since = clock.now;
  }

  function plan(): void {
    forgetPlan();
    if (jobs.size === 0) return;
    const shortest = Math.min(...Array.from(jobs, ({ left }) => left));
    forgetPlan = clock.after(shortest * jobs.size, finish);
  }

  function finish(): void {
    settle();
    const done = [...jobs].filter(({ left }) => left <= 0);
    for (const job of done) jobs.delete(job);
    plan();
    for (const job of done) job.goOn();
  }

  return {
    *work(ms) {
      yield (goOn) => {
        settle();
        const job = { left: ms, goOn };
        jobs.add(job);
        plan();
        return () => {
          settle();
          jobs.delete(job);
          plan();
        };
      };
    },
  };
}
