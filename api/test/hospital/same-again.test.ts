import assert from 'node:assert/strict';
import { before, test } from 'node:test';
import type { Break, Hospital, ServiceName } from '../../src/contract';
import { SERVICES } from '../../src/hospital';
import { loadSqlite, nameOf, open, use } from './helpers/house';
import { repairsOf } from './helpers/repairs';

before(loadSqlite);

const see = (hospital: Hospital) => ({
  ...hospital.snapshot(),
  check: hospital.check(),
  details: Object.keys(SERVICES).map((name) => hospital.look(name as ServiceName)),
});

const breaks: Break[][] = [
  [],
  [{ fault: 'missing-index', variant: 0 }],
  [{ fault: 'flood', variant: 1 }],
  [{ fault: 'memory-leak', variant: 1 }],
  [{ fault: 'wrong-units', variant: 0 }, { fault: 'bad-release', variant: 0 }],
];

for (const some of breaks) {
  test(`the same seed and the same calls give the same hospital, to the last number: ${nameOf(...some) || 'calm'}`, () => {
    /** Somebody who looks all the time in small steps must see the same as somebody who jumps ahead */
    const tell = (step: number, looks: boolean) => {
      const hospital = open(17, 0);
      const answers: string[] = [];
      const pass = (milliseconds: number) => {
        for (let passed = 0; passed < milliseconds; passed += step) {
          hospital.run(step);
          if (looks) see(hospital);
        }
      };
      pass(30_000);
      hospital.break(...some);
      pass(20_000);
      for (const { tool, args } of [{ tool: 'look_around' as const, args: {} }, ...some.flatMap(repairsOf)]) {
        answers.push(use(hospital, tool, args).text);
        pass(5000);
      }
      pass(20_000);
      return { answers, ...see(hospital) };
    };
    assert.deepEqual(tell(50, true), tell(5000, false));
  });
}

test('another seed brings other people at other moments', () => {
  const [one, other] = [see(open(1)), see(open(2))];
  assert.notDeepEqual(one.details, other.details);
});

test('two hospitals at the same time do not disturb each other', () => {
  const alone = open(21, 60_000);
  const [first, second] = [open(21, 0), open(21, 0)];
  second.break({ fault: 'old-password', variant: 1 });
  use(second, 'change_setting', { service: 'rooms', setting: 'keep-charts', value: '10' });
  for (let second20 = 0; second20 < 3; second20++) {
    first.run(20_000);
    second.run(20_000);
  }
  assert.deepEqual(see(first), see(alone));
});
