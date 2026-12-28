import assert from 'node:assert/strict';
import { before, describe, test } from 'node:test';
import type { Break, Hospital } from '../../src/contract';
import { FAULTS, SERVICES } from '../../src/hospital';
import { findVariant } from '../../src/hospital/faults';
import { BREAKS, loadSqlite, nameOf, open, runUntil, use } from './helpers/house';
import { repairsOf } from './helpers/repairs';

before(loadSqlite);

/** Says whether every step was possible */
const repair = (hospital: Hospital, one: Break): boolean => repairsOf(one).every(({ tool, args }) => use(hospital, tool, args).ok);

/** For any two kinds of faults the first forms that do not change the same program */
const pairs = FAULTS.flatMap((first, index) =>
  FAULTS.slice(index + 1).flatMap((second) => {
    const forms = BREAKS.filter(({ fault }) => fault === first.id).flatMap((one) => BREAKS.filter(({ fault }) => fault === second.id).map((other) => [one, other] as const));
    return forms.filter(([one, other]) => findVariant(one).at !== findVariant(other).at).slice(0, 1);
  }),
);

describe('two breaks at once can be repaired one after the other', () => {
  for (const [one, other] of pairs) {
    test(nameOf(one, other), () => {
      const hospital = open(5);
      hospital.break(one, other);
      hospital.run(20_000);
      assert.equal(hospital.check().isHealthy, false);
      const { text } = use(hospital, 'look_around');
      assert.ok(text.length <= 900 && Object.keys(SERVICES).every((name) => text.includes(`${name}: `)), text);
      const isPossible = repair(hospital, one);
      hospital.run(10_000);
      assert.equal(hospital.check().isHealthy, false, 'one of them is still there');
      assert.ok(repair(hospital, other));
      // On a full disk there is no room for an index, and without a valid badge nobody can send anything again
      if (!isPossible) assert.ok(repair(hospital, one));
      assert.ok(runUntil(hospital, 20_000, () => hospital.check().isHealthy) <= 20_000, hospital.check().problems.join(' '));
      assert.deepEqual(hospital.check().harm, []);
    });
  }
});

describe('two forms of the same fault are two causes, also when the second one comes later', () => {
  // Both forms of wrong units are releases of the same program, so there can only be one of them
  for (const { id: fault } of FAULTS.filter(({ id }) => id !== 'wrong-units')) {
    test(fault, () => {
      const hospital = open(8);
      const [first, second]: Break[] = [{ fault, variant: 0 }, { fault, variant: 1 }];
      hospital.break(first!);
      hospital.run(20_000);
      hospital.break(second!);
      assert.ok(repair(hospital, first!));
      hospital.run(10_000);
      assert.equal(hospital.check().isHealthy, false, 'the second one is still there');
      assert.ok(repair(hospital, second!));
      assert.ok(runUntil(hospital, 30_000, () => hospital.check().isHealthy) <= 30_000, hospital.check().problems.join(' '));
    });
  }
});

describe('repairing one of two is visible', () => {
  const visible: [Break, Break][] = [
    [{ fault: 'crash', variant: 1 }, { fault: 'flood', variant: 0 }],
    [{ fault: 'missing-index', variant: 1 }, { fault: 'expired-certificate', variant: 0 }],
    [{ fault: 'poison-message', variant: 1 }, { fault: 'bad-release', variant: 0 }],
    [{ fault: 'wrong-clock', variant: 1 }, { fault: 'wrong-units', variant: 0 }],
    [{ fault: 'memory-leak', variant: 0 }, { fault: 'wrong-address', variant: 1 }],
  ];
  for (const [one, other] of visible) {
    test(nameOf(one, other), () => {
      const [repaired, left] = [open(6), open(6)];
      for (const hospital of [repaired, left]) {
        hospital.break(one, other);
        hospital.run(20_000);
      }
      assert.ok(repair(repaired, one));
      left.run(repaired.snapshot().now - left.snapshot().now);
      for (const hospital of [repaired, left]) hospital.run(20_000);
      const [better, worse] = [repaired.snapshot(), left.snapshot()];
      assert.ok(better.beats > worse.beats + 10, `${better.beats} pieces of work are done, and ${worse.beats} without the repair`);
      assert.ok(better.pulse > worse.pulse);
      assert.ok(better.alarms.length > 0, 'the other one still hurts');
    });
  }
});
