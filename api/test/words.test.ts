import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { ToolCall } from '../src/contract';
import { TOOLS } from '../src/agent/tools';
import { askFor, sayCall, sayDone } from '../src/agent/words';
import { call } from './helpers/engineers';

const SAID: [ToolCall, string][] = [
  [call('look_around'), 'Looks at the whole hospital'],
  [call('read_log', { service: 'front-desk' }), 'Reads the log of the front desk'],
  [call('read_log', { service: 'rooms' }), 'Reads the log of the doctors\' rooms'],
  [call('check_service', { service: 'badges' }), 'Checks the badge service: settings, load, clock'],
  [call('recent_changes'), 'Looks at what was changed lately'],
  [call('check_database'), 'Looks into the database'],
  [call('check_queue'), 'Looks at the messages that wait in the queue'],
  [call('test_connection', { from: 'lab', to: 'analyzer' }), 'Tries a call from the lab to the analyzer'],
  [call('restart', { service: 'pharmacy' }), 'Restarts the pharmacy'],
  [call('roll_back', { service: 'lab' }), 'Goes back to the previous release of the lab'],
  [call('change_setting', { service: 'pharmacy', setting: 'log-level', value: 'info' }), 'Sets log-level of the pharmacy to "info"'],
  [call('create_index', { table: 'patients', column: 'name' }), 'Creates an index on name in the table patients'],
  [call('stop_session', { session: 'report-7' }), 'Ends the database session report-7'],
  [call('delete_files', { kind: 'debug-logs' }), 'Deletes the debug logs'],
  [call('set_message_aside', { message: 'result-17' }), 'Puts the message result-17 aside for a person'],
  [call('set_clock', { service: 'badges' }), 'Sets the clock of the badge service to the right time'],
  [call('block_sender', { sender: 'kiosk-3' }), 'Blocks all requests from kiosk-3'],
  [call('renew_certificate', { connection: 'lab-analyzer' }), 'Gets a new certificate for lab-analyzer'],
  [call('send_again', { what: 'prescriptions' }), 'Sends the missing prescriptions once more'],
  [call('finish'), 'Has the whole hospital checked'],
  [call('call_a_person'), 'Calls a person for help'],
];

test('every call is said in plain words', () => {
  assert.deepEqual(SAID.map(([said]) => sayCall(said)), SAID.map(([, words]) => words));
  assert.deepEqual(new Set(SAID.map(([{ tool }]) => tool)), new Set(Object.keys(TOOLS)));
});

test('the same words make a question and a report', () => {
  const rollBack = call('roll_back', { service: 'front-desk' });
  assert.equal(askFor(rollBack), 'Go back to the previous release of the front desk?');
  assert.equal(sayDone(rollBack), 'Went back to the previous release of the front desk');
});
