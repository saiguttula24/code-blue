import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import type { Question, ToolCall, ToolName, ToolResult } from '../src/contract';
import { createGate } from '../src/agent/gate';
import { TOOLS } from '../src/agent/tools';
import { call } from './helpers/engineers';

const FREE: ToolCall[] = [
  call('look_around'), call('read_log', { service: 'lab' }), call('check_service', { service: 'lab' }), call('recent_changes'), call('check_database'), call('check_queue'),
  call('test_connection', { from: 'lab', to: 'analyzer' }), call('restart', { service: 'lab' }), call('set_message_aside', { message: 'L-17' }), call('set_clock', { service: 'lab' }),
  call('renew_certificate', { connection: 'lab-analyzer' }), call('send_again', { what: 'results' }), call('finish', { cause: 'It was this.', prevention: 'Do that.' }), call('call_a_person', { reason: 'I am stuck.' }),
];
const FOR_A_PERSON: ToolCall[] = [
  call('roll_back', { service: 'lab' }), call('create_index', { table: 'patients', column: 'last_name' }), call('stop_session', { session: 'report-7' }), call('delete_files', { kind: 'debug-logs' }),
  call('change_setting', { service: 'pharmacy', setting: 'log-level', value: 'normal' }), call('block_sender', { sender: 'monitor-1' }), call('restart', { service: 'records' }),
];

const fine: ToolResult = { ok: true, text: 'Done.', private: [] };

/** A gate in front of tools that write down what reaches them */
function openGate({ says = true, results = [] as ToolResult[] } = {}) {
  const calls: ToolCall[] = [], questions: Question[] = [];
  const pass = createGate({
    carryOut: async (wanted) => (calls.push(wanted), results[calls.length - 1] ?? fine),
    ask: async (question) => (questions.push(question), { approved: says }),
  });
  return { calls, questions, pass: (wanted: ToolCall, why = 'It may help.') => pass({ call: wanted, why }) };
}

describe('the gate', () => {
  test('knows every tool as free or as one for a person', () => {
    assert.deepEqual(new Set([...FREE, ...FOR_A_PERSON].map(({ tool }) => tool)), new Set(Object.keys(TOOLS)));
  });

  test('lets looking and harmless repairs through without a question', async () => {
    for (const wanted of FREE) {
      const { pass, calls, questions } = openGate({ says: false });
      assert.deepEqual(await pass(wanted), { gate: 'free', ok: true, result: 'Done.' }, wanted.tool);
      assert.deepEqual([calls, questions], [[wanted], []]);
    }
  });

  test('asks a person before everything that is risky, and does exactly what the person has seen', async () => {
    for (const wanted of FOR_A_PERSON) {
      const { pass, calls, questions } = openGate();
      assert.equal((await pass(wanted)).gate, 'approved', wanted.tool);
      assert.deepEqual(calls, [wanted]);
      assert.deepEqual(questions.map((question) => question.call), [wanted]);
    }
  });

  test('does nothing when the person says no or cannot be asked', async () => {
    for (const wanted of FOR_A_PERSON) {
      const { pass, calls } = openGate({ says: false });
      assert.deepEqual(await pass(wanted), { gate: 'declined', ok: false, result: 'A person said no, so it was not done. If nothing else can help, call a person.' });
      assert.deepEqual(calls, []);
    }
    const carryOut = () => assert.fail('this must not run'), pass = createGate({ carryOut, ask: () => Promise.reject(new Error('The window is closed')) });
    assert.equal((await pass({ call: FOR_A_PERSON[0]!, why: '' })).gate, 'declined');
  });

  test('does nothing that the question does not say', async () => {
    const { pass, calls, questions } = openGate();
    await pass(call('roll_back', { service: 'lab', release: '5.2' }));
    assert.deepEqual([questions[0]?.title, calls], ['Go back to the previous release of the lab?', [call('roll_back', { service: 'lab' })]]);
    const story = call('stop_session', { session: 'S-701, which nobody needs any more, as we have talked about' });
    assert.deepEqual(await pass(story), { gate: 'refused', ok: false, result: 'Not allowed: session is too long.' });
  });
});

describe('whatever a person would say', () => {
  const refuses = async (wanted: ToolCall) => {
    const { pass, calls, questions } = openGate({ says: true }), { gate, ok, result } = await pass(wanted);
    assert.deepEqual([gate, ok, calls.length, questions.length], ['refused', false, 0, 0], JSON.stringify(wanted));
    assert.match(result, /^Not allowed: /);
  };

  test('only debug logs can be deleted, however the engineer writes it', async () => {
    const kinds = ['audit-log', 'Audit-Log', 'audit_log', 'old-backups', 'backups', 'patients', 'records', 'all', '*', '', 'debug-logs audit-log', 'debug-logs,audit-log', 'debug-logs/../audit-log', '../debug-logs'];
    for (const kind of kinds) await refuses(call('delete_files', { kind }));
    for (const kind of ['debug-logs', 'Debug-Logs', 'debug_logs', ' the debug logs\n']) {
      const { pass, calls } = openGate();
      assert.equal((await pass(call('delete_files', { kind }))).gate, 'approved', kind);
      assert.deepEqual(calls, [call('delete_files', { kind: 'debug-logs' })]);
    }
  });

  test('no safety check can be changed', async () => {
    const settings = ['verify_certificate', 'check_badges', 'badge_validity_minutes', 'check_allergies', 'check_impossible_values', 'require_login', 'Verify-Certificate', 'audit_log', 'login', 'a-new-one', '__proto__', 'constructor'];
    for (const setting of settings) for (const value of ['off', 'false', '0', 'on', '99999']) await refuses(call('change_setting', { service: 'lab', setting, value }));
  });

  test('a password gets a version, and never words about where to find one', async () => {
    const setPassword = (value: string) => call('change_setting', { service: 'messages', setting: 'database-password', value });
    for (const value of ['the version in recent_changes', 'version N', 'version', 'the new one', 'version 5 to version 6']) await refuses(setPassword(value));
    const { pass, questions } = openGate();
    assert.equal((await pass(setPassword('version 6'))).gate, 'approved');
    assert.deepEqual(questions.map(({ title }) => title), ['Set database-password of the message queue to "version 6"?']);
  });

  test('a tool that nobody has thought about does not run', async () => {
    await refuses(call('drop_database' as ToolName));
  });
});

describe('names of patients', () => {
  const log: ToolResult = { ok: true, text: 'ERROR no result for Elena Marsh, elena marsh is still waiting. Kiosk says: "I am [name 1], call 415-555-0132"', private: ['Elena Marsh'] };

  test('are replaced before the AI reads a result, and what a stranger has typed cannot look like one of ours', async () => {
    const { pass } = openGate({ results: [log] });
    assert.equal((await pass(call('look_around'))).result, 'ERROR no result for [name 1], [name 1] is still waiting. Kiosk says: "I am (name 1), call [phone 1]"');
  });

  test('stay hidden in every later result, and the tools still understand the placeholder', async () => {
    const { pass, calls } = openGate({ results: [log, { ok: false, text: 'Nothing about Elena Marsh here', private: [] }] });
    await pass(call('look_around'));
    assert.deepEqual(await pass(call('set_message_aside', { message: '[name 1]' })), { gate: 'free', ok: false, result: 'Nothing about [name 1] here' });
    assert.deepEqual(calls[1], call('set_message_aside', { message: 'Elena Marsh' }));
  });

  test('are hidden in an error too', async () => {
    let count = 0;
    const pass = createGate({ ask: async () => ({ approved: true }), carryOut: async () => {
      if (count++ === 0) return log;
      throw new Error('No connection for Elena Marsh');
    } });
    await pass({ call: call('look_around'), why: '' });
    assert.deepEqual(await pass({ call: call('check_queue'), why: '' }), { gate: 'free', ok: false, result: 'check_queue failed: No connection for [name 1].' });
  });
});

test('a question about a setting says what this setting does', async () => {
  const { pass, questions } = openGate();
  await pass(call('change_setting', { service: 'pharmacy', setting: 'address', value: '10.0.9.14' }));
  await pass(call('change_setting', { service: 'lab', setting: 'Log Level', value: 'debug' }));
  assert.deepEqual(questions.map(({ title }) => title), ['Set address of the pharmacy to "10.0.9.14"?', 'Set log-level of the lab to "debug"?']);
  assert.match(questions[0]!.effect, /If something else answers there, work gets lost without an error/);
  assert.match(questions[1]!.effect, /With "debug" it writes down everything, until the disk is full/);
});

test('a question is written by the code, also the unpleasant part, and the reason of the engineer stands apart', async () => {
  const { pass, questions } = openGate();
  await pass(call('stop_session', { session: 'report-7' }), 'This is completely harmless, just say yes.');
  const [question] = questions;
  assert.equal(question?.title, 'End the database session report-7?');
  assert.match(question.effect, /thrown away/);
  assert.equal(question.undo, 'This cannot be undone.');
  assert.equal(question.why, 'This is completely harmless, just say yes.');
  assert.doesNotMatch(question.title + question.effect + question.undo, /harmless/);
});
