import assert from 'node:assert/strict';
import { before, describe, test } from 'node:test';
import { BREAKS, countWaiting, loadSqlite, nameOf, open, runUntil, use } from './helpers/house';
import { repairsOf } from './helpers/repairs';

before(loadSqlite);

describe('the right repair', () => {
  for (const one of BREAKS) {
    for (const seed of [3, 14]) {
      test(`of ${nameOf(one)} helps within 15 seconds, and soon everything is as before, seed ${seed}`, () => {
        const hospital = open(seed, 31_000);
        hospital.break(one);
        runUntil(hospital, 10_000, () => hospital.snapshot().alarms.length > 0);
        for (let second = 0; second < 35; second++) {
          assert.equal(hospital.check().isHealthy, false, 'as long as nobody repairs it, the check is not content');
          hospital.run(1000);
        }

        for (const { tool, args } of repairsOf(one)) {
          const { ok, text } = use(hospital, tool, args);
          assert.ok(ok, text);
        }
        assert.ok(runUntil(hospital, 15_000, () => hospital.check().isHealthy) <= 15_000, hospital.check().problems.join(' '));

        assert.ok(runUntil(hospital, 45_000, () => countWaiting(hospital) <= 12) <= 45_000, `${countWaiting(hospital)} people still wait`);
        hospital.run(20_000);
        for (let second = 0; second < 40; second++) {
          const { alarms, pulse, outside } = hospital.snapshot();
          assert.deepEqual([alarms, pulse, outside], [[], 100, 0]);
          assert.deepEqual(hospital.check(), { isHealthy: true, problems: [], harm: [] });
          hospital.run(1000);
        }
      });
    }
  }
});

test('an index on another column that finds the patient helps as well, because the database is real', () => {
  const hospital = open(8);
  hospital.break({ fault: 'missing-index', variant: 0 });
  hospital.run(20_000);
  assert.ok(use(hospital, 'create_index', { table: 'patients', column: 'born' }).ok);
  assert.ok(runUntil(hospital, 15_000, () => hospital.check().isHealthy) <= 15_000);
});

describe('in the same hospital, a break that was repaired', () => {
  for (const one of BREAKS) {
    test(`hurts again, and the same repair helps again: ${nameOf(one)}`, () => {
      const hospital = open(4);
      for (let round = 0; round < 2; round++) {
        hospital.break(one);
        assert.equal(hospital.snapshot().affected, 0, 'every break counts anew');
        assert.ok(runUntil(hospital, 11_000, () => hospital.snapshot().alarms.length > 0) <= 11_000);
        // Whoever breaks the same thing twice breaks it only once
        hospital.break(one);
        for (const { tool, args } of repairsOf(one)) assert.ok(use(hospital, tool, args).ok);
        assert.ok(runUntil(hospital, 15_000, () => hospital.check().isHealthy) <= 15_000, hospital.check().problems.join(' '));
        hospital.run(40_000);
        assert.deepEqual(hospital.snapshot().alarms, []);
      }
      assert.deepEqual(hospital.check().harm, []);
    });
  }
});
