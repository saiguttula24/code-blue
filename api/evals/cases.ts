import type { Break, FaultId } from '../src/contract';

export interface Case {
  /** 'missing-index-0', 'bad-release-0+flood-0' */
  id: string;
  breaks: Break[];
  seed: number;
}

const FAULTS: FaultId[] = [
  'crash', 'bad-release', 'flood', 'missing-index', 'full-disk', 'stuck-report', 'old-password',
  'wrong-clock', 'poison-message', 'expired-certificate', 'wrong-units', 'wrong-address', 'memory-leak',
];

/** Two at once are harder: the first repair helps only a part, or nothing that anybody can see, and the engineer must not stop there. */
const PAIRS: [Break, Break][] = [
  [{ fault: 'bad-release', variant: 0 }, { fault: 'flood', variant: 0 }],
  [{ fault: 'missing-index', variant: 1 }, { fault: 'expired-certificate', variant: 0 }],
  [{ fault: 'old-password', variant: 0 }, { fault: 'poison-message', variant: 1 }],
  [{ fault: 'wrong-clock', variant: 1 }, { fault: 'full-disk', variant: 0 }],
];

const nameOf = (breaks: Break[]) => breaks.map(({ fault, variant = 0 }) => `${fault}-${variant}`).join('+');

/** Every fault in two forms, and four times two at once. Each has a hospital of its own, with other people. */
export const cases: Case[] = [...FAULTS.flatMap((fault): Break[][] => [[{ fault, variant: 0 }], [{ fault, variant: 1 }]]), ...PAIRS]
  .map((breaks, index) => ({ id: nameOf(breaks), breaks, seed: 100 + index }));

/** For quick comparisons: easy and hard ones, with one and two repairs, with and without errors in a log, and one pair */
export const MIX = ['crash-1', 'bad-release-0', 'flood-1', 'missing-index-0', 'full-disk-0', 'wrong-clock-1', 'wrong-address-1', 'old-password-0+poison-message-1'];
