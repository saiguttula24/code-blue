import type { Break, Fault, FaultId, Result } from '../../../../api/src/contract';
import { chooseForVisitor, chooseFromMenu, waysToBreak } from './ways';

const faults = (['crash', 'flood', 'missing-index', 'wrong-clock'] as FaultId[]).map(
  (id) => ({ id, variants: 2 }) as Fault,
);
const saved = (...breaks: Break[]) => ({ breaks }) as Result;
const results = [
  saved({ fault: 'crash', variant: 1 }),
  saved({ fault: 'wrong-clock', variant: 0 }),
  saved({ fault: 'crash', variant: 0 }, { fault: 'flood', variant: 0 }),
];

describe('what can be broken', () => {
  it('is everything in every form while the AI is live', () => {
    const possible = { faults, results, isLive: true };
    expect(waysToBreak(['crash'], possible)).toEqual([
      [{ fault: 'crash', variant: 0 }],
      [{ fault: 'crash', variant: 1 }],
    ]);
    expect(waysToBreak(['crash', 'flood'], possible)).toHaveLength(4);
  });

  it('is what has a saved run when the AI is not live', () => {
    const possible = { faults, results, isLive: false };
    expect(waysToBreak(['crash'], possible)).toEqual([[{ fault: 'crash', variant: 1 }]]);
    expect(waysToBreak(['missing-index'], possible)).toEqual([]);
    expect(waysToBreak(['flood', 'crash'], possible)).toHaveLength(1);
  });

  it('is everything if there is neither an AI nor a saved run', () => {
    expect(waysToBreak(['flood'], { faults, results: [], isLive: false })).toHaveLength(2);
  });
});

describe('the menu', () => {
  it('takes the form that hurts the place where it is shown', () => {
    const possible = { faults, results, isLive: true };
    expect(chooseFromMenu(['crash', 'flood'], possible)).toEqual([
      { fault: 'crash', variant: 0 },
      { fault: 'flood', variant: 0 },
    ]);
  });

  it('takes another one if only that has a saved run', () => {
    expect(chooseFromMenu(['crash'], { faults, results, isLive: false })).toEqual([
      { fault: 'crash', variant: 1 },
    ]);
  });
});

describe('the big button', () => {
  const possible = { faults, results, isLive: true };

  it('starts with a break that everybody understands', () => {
    expect(chooseForVisitor([], possible)[0].fault).toBe('missing-index');
  });

  it('brings something new as long as there is something new', () => {
    expect(chooseForVisitor(['missing-index', 'flood', 'crash'], possible)[0].fault).toBe(
      'wrong-clock',
    );
  });

  it('starts again when everything has been broken', () => {
    expect(
      chooseForVisitor(['missing-index', 'flood', 'crash', 'wrong-clock'], possible),
    ).toHaveLength(1);
  });

  it('never chooses something without a saved run when the AI is not live', () => {
    const onlySaved = { ...possible, isLive: false };
    const chosen = [0, 0.4, 0.99].map((random) => chooseForVisitor([], onlySaved, () => random));
    expect(chosen.every((breaks) => ['crash', 'wrong-clock'].includes(breaks[0].fault))).toBe(true);
  });
});
