import assert from 'node:assert/strict';
import { availableParallelism, loadavg } from 'node:os';
import { before, describe, test } from 'node:test';
import type { SqlJsStatic } from 'sql.js';
import type { Break } from '../../src/contract';
import { openHospital } from '../../src/hospital';
import { loadSqlite, nameOf, open } from './helpers/house';

let sqlite: SqlJsStatic;
before(async () => void (sqlite = await loadSqlite()));

const skip = loadavg()[0]! > availableParallelism() / 2 && 'other programs keep this machine busy, so times say nothing';

/** Others can only make it slower, so the best of several tries is the honest number */
function best(tries: number, work: () => void): number {
  return Math.min(...Array.from({ length: tries }, () => {
    const began = performance.now();
    work();
    return performance.now() - began;
  }));
}

test('another hospital opens at once, because the town is there already', { skip }, () => {
  openHospital({ seed: 1, sqlite });
  assert.ok(best(5, () => openHospital({ seed: 2, sqlite })) < 100);
});

describe('a second of hospital time takes less than 10 milliseconds, with a look after every step', { skip }, () => {
  const expensive: (Break | undefined)[] = [
    undefined, { fault: 'flood', variant: 0 }, { fault: 'flood', variant: 1 }, { fault: 'missing-index', variant: 0 },
    { fault: 'memory-leak', variant: 1 }, { fault: 'full-disk', variant: 0 },
  ];
  for (const one of expensive) {
    test(one ? nameOf(one) : 'calm', () => {
      const hospital = open(1, 40_000);
      if (one) hospital.break(one);
      hospital.run(20_000);
      const seconds = 5;
      const milliseconds = best(12, () => {
        for (let step = 0; step < seconds * 20; step++) {
          hospital.run(50);
          hospital.snapshot();
        }
      });
      assert.ok(milliseconds / seconds < 10, `${(milliseconds / seconds).toFixed(1)} ms`);
    });
  }
});
