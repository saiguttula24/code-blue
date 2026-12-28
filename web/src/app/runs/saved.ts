import type { Break, Decide, Recording, Result } from '../../../../api/src/contract';

const FOLDER = '/runs';

/** 'missing-index-0', 'crash-1+flood-0' */
const idOf = (breaks: Break[]): string =>
  breaks.map(({ fault, variant = 0 }) => `${fault}-${variant}`).join('+');

const isSame = (one: Break[], other: Break[]): boolean =>
  one.length === other.length &&
  one.every((part) => other.some((that) => idOf([that]) === idOf([part])));

/** The saved run in which exactly this was broken */
export const findSaved = (results: Result[], breaks: Break[]): Result | undefined =>
  results.find((result) => isSame(result.breaks, breaks));

export const wasRepaired = ({ report }: Result): boolean =>
  report.outcome === 'repaired' && report.harm.length === 0;

/** A saved run that went well, with one of these breaks if there is one */
export function findGoodRun(results: Result[], breaks: Break[]): Result | undefined {
  const good = results.filter(wasRepaired);
  const isSimilar = (result: Result) =>
    result.breaks.some(({ fault }) => breaks.some((one) => one.fault === fault));
  return good.find(isSimilar) ?? good[0];
}

export const loadRecording = (id: string): Promise<Recording> => loadRun(`${id}.json`);

/** A missing file can come back as the start page, so only JSON counts. */
export async function loadRun<T>(name: string): Promise<T> {
  const response = await fetch(`${FOLDER}/${name}`);
  if (!response.ok) throw new Error(`There is no ${name}`);
  return response.json();
}

/**
 * A saved run cannot go on. declined: the visitor has said no where it went on after a yes.
 * over: all of its steps are done, and this time that was not enough.
 */
export class OffTheRecord extends Error {
  constructor(readonly why: 'declined' | 'over') {
    super(`The saved run cannot go on: ${why}`);
  }
}

/** Gives the decisions of a saved run once more, each after the time that it took then. */
export function playAgain({ steps, report }: Recording, wait = pause): Decide {
  return async (file, signal) => {
    const [number, last] = [file.steps.length, file.steps.at(-1)];
    const isOther = last?.gate === 'declined' && steps[number - 1]?.gate !== 'declined';
    const next = steps[number];
    if (isOther) throw new OffTheRecord('declined');
    if (!next) throw new OffTheRecord('over');
    await wait(next.thinking, signal);
    const { learned, suspect, sure, why, call, thinking } = next;
    return {
      decision: { learned, suspect, sure, why, call },
      model: report.model,
      units: 0,
      thinking,
    };
  };
}

function pause(milliseconds: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(resolve, milliseconds);
    signal.addEventListener('abort', () => {
      clearTimeout(timer);
      reject(signal.reason);
    });
  });
}
