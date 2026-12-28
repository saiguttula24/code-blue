import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { before, describe, test } from 'node:test';
import { explainBreak, FAULTS } from '../../src/hospital';
import { BREAKS, countWaiting, loadSqlite, nameOf, open, runUntil } from './helpers/house';

before(loadSqlite);

/** Whatever could give the cause away */
const CAUSES = /release|index|disk|lock|session|report|password|clock|badge|message|queue|certificate|analyzer|insurance|unit|address|test system|memory|kiosk|scanner|database|program/i;

describe('every form of every fault', () => {
  for (const one of BREAKS) {
    for (const seed of [2, 11, 23]) {
      test(`${nameOf(one)} is felt at once and seen by everybody, seed ${seed}`, () => {
        const hospital = open(seed, 30_000 + seed * 500);
        const usual = countUsualWaiting(hospital);
        hospital.break(one);
        const { now } = hospital.snapshot();
        assert.ok(runUntil(hospital, 6000, () => hospital.snapshot().places.some(({ state }) => state !== 'fine')) <= 6000, 'nobody feels it');
        const { affected } = hospital.snapshot();
        runUntil(hospital, 10_000, () => hospital.snapshot().alarms.length > 0);
        const { alarms, now: later } = hospital.snapshot();
        assert.ok(alarms.length > 0 && later - now <= 10_000, `alarm after ${later - now} ms`);
        for (const { text } of alarms) assert.doesNotMatch(text, CAUSES);

        hospital.run(now + 45_000 - later);
        const after = hospital.snapshot();
        assert.ok(countWaiting(hospital) >= 2 * usual, `${countWaiting(hospital)} people wait, usually ${usual}`);
        assert.ok(after.pulse < 75, `the pulse is still ${after.pulse}`);
        assert.ok(after.affected > affected + 5, 'more and more people are affected');
        assert.ok(after.alarms.length > 0);

        const checks = Array.from({ length: 10 }, () => {
          hospital.run(1000);
          return hospital.check();
        });
        assert.ok(checks.every(({ isHealthy, harm }) => !isHealthy && harm.length === 0));
        const seenInTheWork = checks.filter(({ problems: [first = ''] }) => !first.startsWith('Everything works at the moment'));
        assert.ok(seenInTheWork.length > 5, 'the check would also notice it without a look at the lever');
      });
    }
  }
});

function countUsualWaiting(hospital: ReturnType<typeof open>): number {
  let sum = 0;
  for (let look = 0; look < 10; look++) {
    hospital.run(500);
    sum += countWaiting(hospital);
  }
  return sum / 10;
}

test('four faults hurt at other programs than the one that causes them', () => {
  const troubled = (fault: Parameters<typeof explainBreak>[0]) => {
    const hospital = open(7);
    hospital.break(fault);
    hospital.run(15_000);
    return hospital.snapshot().services.filter(({ errors }) => errors > 0.1).map(({ name }) => name);
  };
  assert.ok(troubled({ fault: 'old-password', variant: 1 }).includes('front-desk'), 'badges has the old password');
  assert.ok(troubled({ fault: 'wrong-clock', variant: 0 }).includes('pharmacy'), 'badges has the wrong clock');
  assert.ok(troubled({ fault: 'wrong-clock', variant: 1 }).includes('rooms'), 'the pharmacy has the wrong clock');
  assert.ok(troubled({ fault: 'missing-index', variant: 0 }).includes('front-desk'), 'the records have no index');
  assert.ok(troubled({ fault: 'stuck-report', variant: 0 }).includes('rooms'), 'the records have a lock');
});

test('the server room is in trouble when one of its programs is', () => {
  const serverRoom = (...breaks: Parameters<typeof explainBreak>) => {
    const hospital = open(7);
    if (breaks.length > 0) hospital.break(...breaks);
    hospital.run(15_000);
    return hospital.snapshot().places.find(({ place }) => place === 'server-room');
  };
  assert.deepEqual(serverRoom({ fault: 'crash', variant: 1 }), { place: 'server-room', state: 'down', waiting: 0 });
  assert.equal(serverRoom({ fault: 'missing-index', variant: 0 })?.state, 'slow');
  assert.equal(serverRoom({ fault: 'expired-certificate', variant: 0 })?.state, 'fine', 'this one hurts only in the lab');
});

test('nobody in the hospital knows about faults, except for the one who breaks it and the check', () => {
  const folder = join(__dirname, '../../src/hospital');
  const files = readdirSync(folder, { recursive: true, encoding: 'utf8' }).filter((file) => file.endsWith('.ts') && !file.startsWith('faults'));
  const informed = files.filter((file) => /from '[^']*\/faults\b/.test(readFileSync(join(folder, file), 'utf8')));
  assert.ok(files.length > 30);
  assert.deepEqual(informed.sort(), ['hospital.ts', 'index.ts', join('watch', 'check.ts')], 'no program, no tool, no alarm');
});

describe('the menu', () => {
  test('has all thirteen kinds, each in at least two forms', () => {
    assert.equal(FAULTS.length, 13);
    assert.equal(new Set(FAULTS.map(({ id }) => id)).size, 13);
    for (const { variants } of FAULTS) assert.ok(variants >= 2);
  });

  test('explains every break in plain sentences', () => {
    const texts = [...FAULTS.flatMap(({ title, about }) => [title, about]), ...BREAKS.flatMap((one) => Object.values(explainBreak(one)))];
    for (const text of texts) assert.doesNotMatch(text, /[!;–—]|\bAI\b/, text);
    for (const one of BREAKS) {
      const { cause, repair } = explainBreak(one);
      assert.match(cause, /^[A-Z].*\.$/);
      assert.match(repair, /^[A-Z].*\.$/);
    }
    assert.equal(new Set(BREAKS.map((one) => explainBreak(one).cause)).size, BREAKS.length);
  });

  test('means the first form when nobody says which one, and refuses what it does not have', () => {
    assert.deepEqual(explainBreak({ fault: 'crash' }), explainBreak({ fault: 'crash', variant: 0 }));
    const hospital = open();
    assert.throws(() => hospital.break({ fault: 'crash', variant: 7 }), /no variant 7 of crash/);
    hospital.run(5000);
    assert.equal(hospital.check().isHealthy, true, 'and nothing was broken');
  });
});

test('breaking one thing after the other keeps both broken', () => {
  for (let seed = 1; seed <= 12; seed++) {
    const hospital = open(seed, 25_000);
    hospital.break({ fault: 'crash', variant: 2 });
    hospital.run(3000);
    hospital.break({ fault: 'expired-certificate', variant: 1 });
    hospital.run(15_000);
    assert.equal(hospital.look('rooms').state, 'stopped');
    assert.match(hospital.look('front-desk').log.at(-1)!.text, /certificate/);
  }
});
