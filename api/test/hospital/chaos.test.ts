import assert from 'node:assert/strict';
import { before, describe, test } from 'node:test';
import type { Break, Hospital, ServiceDetails, ServiceName, Snapshot, ToolCall } from '../../src/contract';
import { SERVICES } from '../../src/hospital';
import { createRandom, type Random } from '../../src/hospital/kernel/random';
import { BREAKS, loadSqlite, open, runUntil, use } from './helpers/house';
import { repairsOf } from './helpers/repairs';

// What nobody has planned: breaks and tools in any order, several faults at once, settings at their extremes, and what is forbidden, too.

before(loadSqlite);

const PROGRAMS = Object.keys(SERVICES) as ServiceName[];
const EXTREMES: Record<string, string[]> = {
  'requests-at-once': ['1', '500'], connections: ['1', '200'], 'badge-validity': ['1 s', '86400 s'], 'log-level': ['debug'],
  'keep-charts': ['10', 'all'], 'keep-answers': ['25', 'all'], 'label-language': ['both'], 'database-password': ['version 9'],
  address: ['10.0.4.17', '10.0.9.14', '10.0.9.21', '1.2.3.4'],
};
const COLUMNS = {
  patients: ['id', 'name', 'born', 'allergy'], visits: ['patient', 'consent', 'medicine'], orders: ['visit', 'measured'],
  results: ['visit', 'patient', 'glucose', 'message'], prescriptions: ['patient', 'handed_out'], employees: ['role'],
};
const NO_NUMBER = /NaN|undefined|null|Infinity/;

function anyCall({ pick }: Random, hospital: Hospital): ToolCall {
  const service = pick(PROGRAMS);
  const setting = pick(hospital.look(service).settings).name;
  const table = pick(Object.keys(COLUMNS) as (keyof typeof COLUMNS)[]);
  return pick<ToolCall>([
    { tool: 'look_around', args: {} },
    { tool: 'recent_changes', args: {} },
    { tool: 'check_database', args: {} },
    { tool: 'check_queue', args: {} },
    { tool: 'read_log', args: { service } },
    { tool: 'check_service', args: { service } },
    { tool: 'test_connection', args: { from: service, to: pick(PROGRAMS) } },
    { tool: 'restart', args: { service } },
    { tool: 'roll_back', args: { service } },
    { tool: 'set_clock', args: { service } },
    { tool: 'change_setting', args: { service, setting, value: pick(EXTREMES[setting] ?? ['off', 'on']) } },
    { tool: 'create_index', args: { table, column: pick(COLUMNS[table]) } },
    { tool: 'stop_session', args: { session: pick(['S-701', 'S-702', 'S-9']) } },
    { tool: 'delete_files', args: { kind: pick(['debug-logs', 'old-backups', 'audit-log', 'waiting-messages']) } },
    { tool: 'set_message_aside', args: { message: pick(['L-47913', 'D-19988', 'L-9']) } },
    { tool: 'block_sender', args: { sender: pick(['kiosk-3', 'scanner-2']) } },
    { tool: 'renew_certificate', args: { connection: pick(['lab-analyzer', 'front-desk-insurance']) } },
    { tool: 'send_again', args: { what: pick(['results', 'prescriptions']) } },
  ]);
}

function assertPossible(hospital: Hospital, before: Snapshot): Snapshot {
  const now = hospital.snapshot();
  const { people, outside, pulse, services, alarms, beats, treated } = now;
  const spots = people.filter(({ at }) => at !== 'entrance' && at !== 'exit').map(({ at, state, spot }) => `${at} ${state} ${spot}`);
  assert.equal(new Set(spots).size, spots.length, 'nobody shares a spot');
  assert.equal(new Set(people.map(({ id }) => id)).size, people.length, 'nobody is in two places');
  assert.ok(people.length <= 64 && outside >= 0 && outside <= 40, `${people.length} people inside, ${outside} outside`);
  assert.ok(Number.isInteger(pulse) && pulse >= 0 && pulse <= 100, `pulse ${pulse}`);
  assert.ok(beats >= before.beats && treated >= before.treated, 'work that is done stays done');
  for (const { name, requests, errors, duration } of services) {
    assert.ok(requests >= 0 && requests < 1000 && errors >= 0 && errors <= 1 && duration >= 0 && duration < 60_000, `${name}: ${requests} ${errors} ${duration}`);
  }
  assert.doesNotMatch(JSON.stringify([alarms, hospital.check()]), NO_NUMBER);
  return now;
}

/** Puts all settings back to those of the morning, and does the repair of everything that was broken. What is not needed any more is refused. */
function repairEverything(hospital: Hospital, morning: ServiceDetails[], broken: Break[]): void {
  const must = (tool: ToolCall['tool'], args: ToolCall['args']) => {
    const { ok, text } = use(hospital, tool, args);
    assert.ok(ok, text);
  };
  for (const { name: service, settings } of morning) {
    for (const { name: setting, value } of settings) must('change_setting', { service, setting, value });
    must('set_clock', { service });
    must('restart', { service });
  }
  must('delete_files', { kind: 'debug-logs' });
  // The release before can be a broken one as well, when several came one after the other
  for (const { name: service, release } of morning) while (Number(hospital.look(service).release) > Number(release)) must('roll_back', { service });
  for (const { tool, args } of broken.flatMap(repairsOf)) if (tool !== 'roll_back') use(hospital, tool, args);
  for (const what of ['results', 'prescriptions']) must('send_again', { what });
}

describe('whatever happens, all numbers stay possible, and in the end everything can be repaired', () => {
  for (let seed = 1; seed <= 8; seed++) {
    test(`hospital ${seed}`, () => {
      const random = createRandom(seed);
      const hospital = open(seed, 20_000);
      const morning = PROGRAMS.map(hospital.look);
      const broken: Break[] = [];
      let last = hospital.snapshot();
      for (let step = 0; step < 50; step++) {
        if (random.next() < 0.25) {
          broken.push(random.pick(BREAKS));
          hospital.break(broken.at(-1)!);
        } else {
          const { tool, args } = anyCall(random, hospital);
          const { text } = use(hospital, tool, args);
          assert.ok(text.length > 0 && text.length <= 900, `${tool} has ${text.length} characters`);
          assert.doesNotMatch(text, NO_NUMBER);
          const [, used, limit] = /Memory (\d+) of (\d+)/.exec(text) ?? [];
          assert.ok(Number(used ?? 0) <= Number(limit ?? 0), text);
        }
        for (let left = random.pick([1, 4, 20]); left > 0; left--) {
          hospital.run(500);
          last = assertPossible(hospital, last);
        }
      }

      // Only a person can let a blocked device in again. In the end both are stuck, so it is right to block them.
      const floods: Break[] = [{ fault: 'flood', variant: 0 }, { fault: 'flood', variant: 1 }];
      hospital.break(...floods);
      repairEverything(hospital, morning, [...floods, ...broken]);
      assert.ok(runUntil(hospital, 60_000, () => hospital.check().isHealthy) <= 60_000, hospital.check().problems.join(' '));
      // Everybody who has waited goes on at the same time, so the line moves through the house once more
      hospital.run(90_000);
      for (let second = 0; second < 20; second++) {
        assert.deepEqual([hospital.check().problems, hospital.snapshot().alarms], [[], []]);
        hospital.run(1000);
      }
    });
  }
});
