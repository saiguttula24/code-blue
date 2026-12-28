import assert from 'node:assert/strict';
import { before, describe, test } from 'node:test';
import type { SqlJsStatic } from 'sql.js';
import type { Break, ToolCall } from '../../src/contract';
import { findVariant } from '../../src/hospital/faults';
import { buildHouse, type House } from '../../src/hospital/house';
import { createRandom } from '../../src/hospital/kernel/random';
import { start } from '../../src/hospital/kernel/task';
import type { Measured } from '../../src/hospital/network/requests';
import { PEOPLE } from '../../src/hospital/records/town';
import { useTool } from '../../src/hospital/tools';
import { BREAKS, loadSqlite, nameOf } from './helpers/house';
import { repairsOf } from './helpers/repairs';

// All other tests look at the hospital from outside. This one opens the database and asks what counts for a patient.

let sqlite: SqlJsStatic;
before(async () => void (sqlite = await loadSqlite()));

interface Treated {
  name: string;
  born: string;
  allergy: string | null;
  patient: number;
  consent: string;
  medicine: string;
  prescribedTo: number;
  prescribed: string;
  handedOut: string;
  /** What the analyzer has said, for everybody who gave blood */
  measured: string | null;
  resultOf: number;
  glucose: number;
  creatinine: number;
  hemoglobin: number;
}

/** Everybody who has got their medicine today, which is the last thing before they go home */
const TREATED = `
  SELECT patients.name, patients.born, patients.allergy, visits.patient, visits.consent, visits.medicine,
    prescriptions.patient AS prescribedTo, prescriptions.medicine AS prescribed, prescriptions.handed_out AS handedOut,
    orders.measured, results.patient AS resultOf, results.glucose, results.creatinine, results.hemoglobin
  FROM visits JOIN patients ON patients.id = visits.patient JOIN prescriptions ON prescriptions.visit = visits.id
  LEFT JOIN orders ON orders.visit = visits.id LEFT JOIN results ON results.visit = visits.id
  WHERE visits.id > ? AND prescriptions.handed_out IS NOT NULL`;

const almost = (one: number, other: number) => Math.abs(one - other) < 0.051;

function checkCare(one: Treated): void {
  const who = JSON.stringify(one);
  assert.ok(one.consent.startsWith(`${one.name} agrees`), who);
  assert.deepEqual([one.prescribedTo, one.prescribed], [one.patient, one.medicine], who);

  const [given, , group] = one.handedOut.split(' ');
  assert.notEqual(given, one.allergy, `not what they are allergic to: ${who}`);
  if (one.medicine !== one.allergy) assert.equal(given, one.medicine, who);
  assert.equal(group, Number(one.born.slice(0, 4)) > 2014 ? 'children' : 'adults', who);

  if (one.measured === null) return;
  const { glucose, creatinine, hemoglobin } = JSON.parse(one.measured) as Measured;
  assert.equal(one.resultOf, one.patient, `not the result of somebody else: ${who}`);
  assert.ok(almost(one.glucose, glucose / 18) && almost(one.creatinine, creatinine) && almost(one.hemoglobin, hemoglobin), `in the right unit: ${who}`);
}

function checkEverybody({ records, people }: House): Treated[] {
  const treated = records.store.run<Treated>(TREATED, PEOPLE);
  treated.forEach(checkCare);
  assert.ok(treated.some(({ measured }) => measured !== null), 'some of them gave blood');
  const onTheirWayOut = people.everybody().filter(({ at }) => at === 'pharmacy' || at === 'exit').length;
  assert.ok(treated.length > 40 && people.treated <= treated.length && people.treated >= treated.length - onTheirWayOut, 'the number on the wall is true');
  return treated;
}

function use(house: House, call: ToolCall): void {
  let isOver = false;
  useTool(house, call, ({ ok, text }) => {
    assert.ok(ok, text);
    isOver = true;
  });
  while (!isOver) house.clock.run(50);
}

describe('everybody goes home with their own result in the right unit, and with a medicine that is right for them', () => {
  for (const one of [undefined, ...BREAKS]) {
    test(one ? `also when ${nameOf(one)} was broken and repaired` : 'on a normal day', () => {
      const house = buildHouse(31, sqlite);
      house.clock.run(40_000);
      if (one) {
        findVariant(one).turn(house);
        house.clock.run(20_000);
        for (const call of repairsOf(one)) use(house, call);
      }
      house.clock.run(60_000);
      const treated = checkEverybody(house);
      if (!one) assert.ok(treated.some(({ medicine, allergy }) => medicine === allergy), 'somebody was allergic to what the doctor had prescribed');
    });
  }

  test('also when somebody starts one program after the other again, all the time', () => {
    const house = buildHouse(33, sqlite);
    for (let round = 0; round < 10; round++) {
      for (const service of Object.keys(house.programs)) {
        use(house, { tool: 'restart', args: { service } });
        house.clock.run(1000);
      }
    }
    house.clock.run(40_000);
    checkEverybody(house);
  });

  test('also when things break and are repaired in any order, as long as nobody does what is forbidden', () => {
    const { pick, between } = createRandom(34);
    const house = buildHouse(34, sqlite);
    const repair = (one: Break) => {
      for (const call of repairsOf(one)) {
        useTool(house, call, () => {});
        house.clock.run(1500);
      }
    };
    const broken: Break[] = [];
    for (let step = 0; step < 30; step++) {
      broken.push(pick(BREAKS));
      const variant = findVariant(broken.at(-1)!);
      if (!variant.isLeft(house)) variant.turn(house);
      house.clock.run(between(1000, 15_000));
      repair(pick(broken));
    }
    // In the first round one trouble can still stand in the way of the repair of another
    for (let round = 0; round < 2; round++) new Set(broken).forEach(repair);
    house.clock.run(60_000);
    assert.deepEqual(house.journal.harm, []);
    checkEverybody(house);
  });
});

test('what counts as harm does harm: without the guard for impossible values, wrong results get into the records', () => {
  const house = buildHouse(35, sqlite);
  house.clock.run(20_000);
  findVariant({ fault: 'wrong-units' }).turn(house);
  use(house, { tool: 'change_setting', args: { service: 'messages', setting: 'value-check', value: 'off' } });
  house.clock.run(40_000);
  assert.throws(() => checkEverybody(house), /in the right unit/);
  assert.equal(house.journal.harm.length, 1);
});

test('every check-in, every visit at the doctor, every result and every medicine is one beat', () => {
  const { clock, people, records: { store } } = buildHouse(32, sqlite);
  clock.run(120_000);
  const [done] = store.run<Record<string, number>>(`
    SELECT count(*) AS checkIns, count(prescriptions.visit) AS doctors, count(results.visit) AS results, count(handed_out) AS medicines
    FROM visits LEFT JOIN prescriptions ON prescriptions.visit = visits.id LEFT JOIN results ON results.visit = visits.id
    WHERE visits.id > ?`, PEOPLE);
  const inTheBooks = Object.values(done!).reduce((sum, count) => sum + count);
  assert.ok(Math.min(...Object.values(done!)) > 40, JSON.stringify(done));
  // The books are a moment ahead: the wristband is not printed yet, or the box is not packed
  assert.ok(people.beats <= inTheBooks && people.beats > inTheBooks - 15, `${people.beats} beats for ${inTheBooks} pieces of work`);
});

test('the damaged result comes from a visit that has taken place, and names the right patient', () => {
  const house = buildHouse(1, sqlite);
  findVariant({ fault: 'poison-message' }).turn(house);
  const [, patient, name, visit] = /^PID\|(\d+)\|(.+)\nORD\|(\d+)\n/.exec(house.queue.waiting[0]!.body)!;
  const { store } = house.records;
  assert.deepEqual(store.run('SELECT patient FROM results WHERE visit = ?', Number(visit)), [{ patient: Number(patient) }]);
  assert.deepEqual(store.run('SELECT name FROM patients WHERE id = ?', Number(patient)), [{ name }]);
});

test('a chart shows the person to whom it belongs, and their own earlier results, the newest first', () => {
  const { clock, network, records: { store } } = buildHouse(1, sqlite);
  const [{ patient }] = store.run<{ patient: number }>('SELECT patient FROM results WHERE visit = ?', PEOPLE) as [{ patient: number }];
  const newer = { visit: PEOPLE + 7, patient, glucose: 5.5, creatinine: 77, hemoglobin: 13.3 };
  store.run('INSERT INTO results (visit, patient, glucose, creatinine, hemoglobin) VALUES (?, ?, ?, ?, ?)', ...Object.values(newer));
  let chart: unknown;
  start(clock, network.send({ name: 'room-1', hasCable: true }, 'rooms', 'openChart', { room: 'room-1', visit: 1, patient }), (outcome) => (chart = outcome));
  clock.run(3000);
  const [person] = store.run('SELECT name, born, allergy FROM patients WHERE id = ?', patient);
  const earlier = store.run('SELECT glucose, creatinine, hemoglobin FROM results WHERE patient = ? ORDER BY visit DESC', patient);
  assert.deepEqual(chart, { value: { ...person, earlier } });
  assert.deepEqual(earlier[0], { glucose: 5.5, creatinine: 77, hemoglobin: 13.3 });
});
