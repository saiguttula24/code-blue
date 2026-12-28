import type { Break, Fault, FaultId, Result } from '../../../../api/src/contract';

/** What the big button breaks first: easy to understand, and everybody can see what happens */
const GOOD_TO_START: FaultId[] = ['missing-index', 'bad-release', 'flood', 'stuck-report'];

export interface Possible {
  faults: Fault[];
  /** Runs that are saved */
  results: Result[];
  isLive: boolean;
}

/**
 * All ways to break exactly these things. Without the live AI only those count that have a saved run.
 * If there are none at all, everything can be broken, and nobody comes.
 */
export function waysToBreak(ids: FaultId[], { faults, results, isLive }: Possible): Break[][] {
  if (!isLive && results.length > 0) {
    return results.map(({ breaks }) => breaks).filter((breaks) => isSame(breaks, ids));
  }
  return ids.reduce<Break[][]>(
    (ways, id) => {
      const { variants } = faults.find((fault) => fault.id === id)!;
      const forms = Array.from({ length: variants }, (_, variant) => ({ fault: id, variant }));
      return ways.flatMap((way) => forms.map((form) => [...way, form]));
    },
    [[]],
  );
}

const isSame = (breaks: Break[], ids: FaultId[]): boolean =>
  breaks.length === ids.length && ids.every((id) => breaks.some(({ fault }) => fault === id));

/** The first form of a break hurts the place where the menu shows it, so the menu takes it if it can. */
export function chooseFromMenu(ids: FaultId[], possible: Possible): Break[] {
  const ways = waysToBreak(ids, possible);
  return ways.find((way) => way.every(({ variant }) => variant === 0)) ?? pick(ways);
}

/** Something that this visitor has not broken yet, as long as there is something */
export function chooseForVisitor(
  seen: FaultId[],
  possible: Possible,
  random = Math.random,
): Break[] {
  const canBreak = (id: FaultId) => waysToBreak([id], possible).length > 0;
  const all = possible.faults.map(({ id }) => id).filter(canBreak);
  const isNew = (id: FaultId) => !seen.includes(id);
  const start = GOOD_TO_START.find((id) => isNew(id) && all.includes(id));
  const fresh = all.filter(isNew);
  return pick(
    waysToBreak([start ?? pick(fresh.length > 0 ? fresh : all, random)], possible),
    random,
  );
}

export const pick = <T>(all: T[], random = Math.random): T =>
  all[Math.floor(random() * all.length)];
