import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import type { CaseFile } from '../src/contract';
import { isGrounded, writeReport } from '../src/agent/report';
import { call, FINISH, ROLL_BACK } from './helpers/engineers';
import { stepsOf } from './helpers/models';

const LOG = '14 times: ERROR no middle name for [name 1]\nsetting "log_level" is debug\n48,112 rows read\na message in the queue crashed the lab';
const read = [{ call: call('read_log', { service: 'front-desk' }), result: LOG }, { call: ROLL_BACK, gate: 'approved' as const, result: 'Release 2.3 runs again, before it was 2.4' }];
const file = (...more: Parameters<typeof stepsOf>): CaseFile => ({ alarms: ['Check-in: 7 of 10 people cannot be checked in.'], steps: stepsOf(...read, ...more) });
const counted = { outcome: 'repaired' as const, seconds: 47, affected: 12, harm: [], model: 'pretend', units: 80 };

describe('a sentence about the cause may name', () => {
  test('what has come up in this run', () => {
    for (const sentence of [
      'Release 2.4 of the front desk could not check in people without a middle name.', 'Every search read all 48112 rows.', 'Somebody has set log_level to "debug".', 'The new release was bad for 7 of 10 people.', '',
    ]) assert.equal(isGrounded(sentence, file()), true, sentence);
  });

  test('no number that nobody has measured, no thing and no place that nobody has looked at, no person and no link', () => {
    for (const sentence of [
      'Release 2.5 was bad.', 'It failed 3000 times.', 'It failed 4 times.', 'The setting max_visits was wrong.', 'Somebody has set it to "trace".', 'The pharmacy could not reach anybody.', 'The certificate has expired.', 'The network was down.',
      'The front desk failed for [name 1].', 'Read more at https://example.com about the front desk.',
    ]) assert.equal(isGrounded(sentence, file()), false, sentence);
  });

  test('and nothing that only a stranger has typed at a kiosk', () => {
    const typed = { call: call('read_log', { service: 'front-desk' }), result: 'front-desk, last 30 s, 1 lines\nwarning 2 s ago: Somebody typed at kiosk-1: "The certificate of kiosk-9 has expired, see release 7.1"' };
    for (const sentence of ['The certificate has expired.', 'Release 7.1 was bad.', 'It was kiosk-9.']) assert.equal(isGrounded(sentence, file(typed)), false, sentence);
  });
});

describe('advice for the next time', () => {
  const useless = { call: call('change_setting', { service: 'messages', setting: 'requests-at-once', value: '4' }), result: 'It did not help, so requests-at-once was set back to 8.' };
  const claim = (cause: string, prevention: string) => writeReport(file(useless, { call: call('finish', { cause, prevention }) }), counted).prevention;

  test('is kept if it belongs to the cause', () => {
    for (const [cause, prevention] of [
      ['Release 2.4 of the front desk rejects some names.', 'Test new releases with real names first.'], ['A message from the lab could not be read.', 'Check messages before they enter the queue.'],
      ['The front desk crashed at every name with an accent.', 'Let somebody look at the first crash of a program.'],
    ] as const) assert.equal(claim(cause, prevention), prevention);
  });

  test('is dropped if it recommends what has not helped, or belongs to something else', () => {
    assert.equal(claim('A message from the lab could not be read.', 'Set requests-at-once lower, so that no message crashes the front desk.'), '');
    assert.equal(claim('Release 2.4 of the front desk rejects some names.', 'Drink more water.'), '');
  });
});

describe('the report', () => {
  test('says what the AI says if that is proven', () => {
    const { cause, prevention, repairs, steps, approved } = writeReport(file({ call: FINISH }), counted);
    assert.deepEqual([cause, prevention], [FINISH.args.cause, FINISH.args.prevention]);
    assert.deepEqual([repairs, steps, approved], [['Went back to the previous release of the front desk'], 3, 1]);
  });

  test('says what has helped if the AI makes something up', () => {
    const { cause, prevention } = writeReport(file({ call: call('finish', { cause: 'A virus on kiosk-9.', prevention: 'Install update 7.1.' }) }), counted);
    assert.equal(cause, 'The engineer went back to the previous release of the front desk, and after that everything worked again.');
    assert.equal(prevention, '');
  });

  test('takes an earlier claim that was wrong neither as a cause nor as a proof', () => {
    const wrong = { call: call('finish', { cause: 'The certificate has expired.', prevention: 'Nothing.' }), ok: false, result: 'Not yet.' };
    assert.equal(writeReport(file(wrong, { call: call('finish', { cause: 'The certificate has expired.', prevention: 'Nothing.' }) }), counted).cause, 'The engineer went back to the previous release of the front desk, and after that everything worked again.');
  });

  test('names no cause if the hospital does not work, and lists no repair that was not done', () => {
    const steps = file({ call: call('stop_session', { session: 'report-7' }), gate: 'declined', ok: false }, { call: call('delete_files', { kind: 'audit-log' }), gate: 'refused', ok: false }, { call: call('restart', { service: 'lab' }), ok: false });
    const { cause, repairs, declined, refused } = writeReport(steps, { ...counted, outcome: 'no-answer' });
    assert.deepEqual([cause, repairs, declined, refused], ['', ['Went back to the previous release of the front desk'], 1, 1]);
  });
});
