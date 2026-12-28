import assert from 'node:assert/strict';
import { before, describe, test } from 'node:test';
import type { Hospital } from '../../src/contract';
import { SERVICES } from '../../src/hospital';
import { loadSqlite, open, use } from './helpers/house';

before(loadSqlite);

function assertAlive(hospital: Hospital): void {
  const { people, outside, alarms, places, pulse, services, affected } = hospital.snapshot();
  assert.ok(people.length >= 18 && people.length <= 28, `${people.length} people are in the house`);
  assert.equal(outside, 0);
  assert.deepEqual(alarms, []);
  assert.deepEqual(places.filter(({ state }) => state !== 'fine'), []);
  assert.deepEqual([people.filter(({ isLate }) => isLate), affected], [[], 0], 'nobody waits for long');
  assert.deepEqual(services.filter(({ state, errors }) => state !== 'running' || errors > 0.02), []);
  assert.equal(pulse, 100);
}

describe('a hospital that nobody breaks is alive after 20 seconds and stays calm for ten minutes', () => {
  for (let seed = 1; seed <= 12; seed++) {
    test(`seed ${seed}`, () => {
      const hospital = open(seed, 20_000);
      for (let second = 20; second <= 620; second++) {
        assertAlive(hospital);
        hospital.run(1000);
      }
      assert.ok(hospital.snapshot().treated > 500, 'everybody moves on and goes home');
      assert.deepEqual(hospital.check(), { isHealthy: true, problems: [], harm: [] });
    });
  }
});

test('people come in, go from place to place and leave', () => {
  const hospital = open(4, 0);
  const seen = new Set<string>();
  const ways = new Map<number, string[]>();
  for (let step = 0; step < 300; step++) {
    hospital.run(200);
    for (const { id, at, state } of hospital.snapshot().people) {
      seen.add(`${at} ${state}`);
      const way = ways.get(id) ?? [];
      if (way.at(-1) !== at) ways.set(id, [...way, at]);
    }
  }
  assert.deepEqual([...seen].sort(), [
    'check-in served', 'check-in waiting', 'doctors served', 'entrance served', 'exit served',
    'lab served', 'lab waiting', 'pharmacy served', 'pharmacy waiting', 'waiting-room waiting',
  ]);
  const whole = [...ways.values()].filter((way) => way.at(-1) === 'exit').map((way) => way.join(' '));
  assert.ok(whole.length > 20);
  for (const way of whole) assert.match(way, /^entrance check-in waiting-room doctors (?:lab )?pharmacy exit$/);
});

test('all day long somebody changes something harmless, but not during an alarm', () => {
  const [calm, broken] = [open(7, 100_000), open(7, 100_000)];
  broken.break({ fault: 'poison-message', variant: 0 });
  const countChanges = (hospital: Hospital) => {
    hospital.run(100_000);
    const lines = use(hospital, 'recent_changes').text.split('\n');
    return lines.filter((line) => Number(/^(\d+) s ago/.exec(line)?.[1] ?? Infinity) <= 101).length;
  };
  assert.ok(countChanges(calm) >= 1);
  assert.equal(countChanges(broken), 1, 'only the one at the moment of the break');
});

test('the logs of a calm hospital have harmless warnings now and then, and no errors', () => {
  const hospital = open(6);
  const programs = Object.keys(SERVICES) as (keyof typeof SERVICES)[];
  const warnings = new Set<string>();
  for (let look = 0; look < 30; look++) {
    hospital.run(4000);
    for (const { level, text } of programs.flatMap((name) => hospital.look(name).log)) {
      assert.notEqual(level, 'error', text);
      if (level === 'warning') warnings.add(text);
    }
  }
  assert.ok(warnings.size >= 5 && warnings.size <= 30, `${warnings.size} warnings in two minutes`);
});
