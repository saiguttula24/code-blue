import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import type { ToolCall } from '../src/contract';
import { findOpenLines, findUndo, isRepairDue, listRepairs } from '../src/agent/repairs';
import { call } from './helpers/engineers';
import { stepsOf } from './helpers/models';

const STILL = 'The check from outside still finds:\n- Lab: 9 people wait.', LESS = 'The check from outside finds less than before, but still:\n- Lab: 2 people wait.', FINE = 'The check from outside finds nothing wrong any more.';
const change = (service: string, setting: string, value: string) => call('change_setting', { service, setting, value });
const read = stepsOf(
  { call: call('recent_changes'), result: '12 s ago, a.kovacs: rooms: keep-charts from 15 to all\n12 s ago, yearly rotation: records: new password for user messages, version 6\n9 min ago, s.haas: lab: moved' },
  { call: call('check_service', { service: 'pharmacy' }), result: 'pharmacy: running for 9 days, release 3.2 (before: 3.1), runs at 10.0.4.14\nSettings: requests-at-once=8, address=10.0.9.14' },
);

describe('a change that has not helped is taken back', () => {
  test('if it was a guess that nothing in this run speaks for', () => {
    const undo = findUndo(change('messages', 'requests-at-once', '4'), 'requests-at-once of messages is 4 now, before it was 8.', read);
    assert.deepEqual(undo, { call: change('messages', 'requests-at-once', '8'), says: 'It did not help, so requests-at-once was set back to 8.' });
    assert.ok(findUndo(change('badges', 'badge-pause', '90 s'), 'badge-pause of badges is 90 s now, before it was 60 s.', read));
  });

  test('but no release comes back by itself: a person has sent it away, and with two faults at once it can be to blame although nothing gets better', () => {
    assert.equal(findUndo(call('roll_back', { service: 'rooms' }), 'rooms runs release 4.1 now, before it was 4.2.', read), undefined);
  });

  test('and nothing that may be the first half of a right repair: the value before the trouble, or one that stands in a result', () => {
    const half: [ToolCall, string][] = [
      [change('rooms', 'keep-charts', '15'), 'keep-charts of rooms is 15 now, before it was all.'], [change('messages', 'database-password', 'version 6'), 'database-password of messages is version 6 now, before it was version 5.'],
      [change('pharmacy', 'address', '10.0.4.14'), 'address of pharmacy is 10.0.4.14 now, before it was 10.0.9.14.'],
    ];
    for (const [wanted, result] of half) assert.equal(findUndo(wanted, result, read), undefined, result);
  });

  test('and not if there is no way back', () => {
    assert.equal(findUndo(call('stop_session', { session: 'S-701' }), 'Session S-701 was stopped.', read), undefined);
    assert.equal(findUndo(call('restart', { service: 'lab' }), 'lab was restarted. It is running now, release 5.1.', read), undefined);
  });
});

test('only repairs that have changed something are listed', () => {
  const steps = stepsOf(
    { call: call('read_log', { service: 'lab' }) },
    { call: change('messages', 'requests-at-once', '4'), result: `requests-at-once of messages is 4 now, before it was 8.\nIt did not help, so requests-at-once was set back to 8.\n${STILL}` },
    { call: call('restart', { service: 'lab' }), result: `lab was restarted.\n${STILL}` },
    { call: call('restart', { service: 'badges' }), result: `badges was restarted.\n${LESS}` },
    { call: call('set_clock', { service: 'rooms' }), result: `The clock of rooms was right already.\n${STILL}` },
    { call: call('renew_certificate', { connection: 'lab-analyzer' }), result: `The certificate lab-analyzer is valid for 90 days now. The one before was still valid.\n${STILL}` },
    { call: call('send_again', { what: 'results' }), result: `No results are missing.\n${STILL}` },
    { call: call('stop_session', { session: 'S-1' }), gate: 'declined', ok: false, result: 'A person said no.' },
    { call: change('lab', 'log-level', 'normal'), result: `log-level of lab is normal now, before it was debug.\n${STILL}` },
    { call: call('delete_files', { kind: 'debug-logs' }), result: `Deleted debug-logs.\n${FINE}` },
  );
  assert.deepEqual(listRepairs(steps).map(({ call: { tool, args } }) => [tool, ...Object.values(args)].join(' ')), ['restart badges', 'change_setting lab log-level normal', 'delete_files debug-logs']);
});

test('a restart that has helped late is listed too', () => {
  const steps = stepsOf({ call: call('restart', { service: 'lab' }), result: `lab was restarted.\n${STILL}` }, { call: call('check_queue'), result: `No messages wait.\n${FINE}` });
  assert.deepEqual(listRepairs(steps), [steps[0]]);
});

describe('what still waits for a repair', () => {
  const routine = [{ call: call('look_around'), result: 'messages: up 8 min, 1.2 requests/s, 0% failed, 3 crashes in a minute' }, { call: call('recent_changes'), result: '5 s ago, p.lindgren: lab: log-level from normal to debug' }];
  const full = { call: call('check_database'), result: 'Slow searches: none\nDisk: 40.0 of 40 GB used: debug-logs 4.2 (written by lab)' }, crash = (count: number) => ({ call: call('read_log', { service: 'messages' }), result: `error ${count}x, last one 1 s ago: Reader crashed: message D-19988 cannot be read` });
  const quietLogs = { call: change('lab', 'log-level', 'normal'), result: `log-level of lab is normal now, before it was debug.\n${STILL}` }, aside = { call: call('set_message_aside', { message: 'D-19988' }), result: `Message D-19988 is out of the queue.\n${LESS}` };
  const readOpen = (...done: Parameters<typeof stepsOf>) => findOpenLines(stepsOf(...done)).map((line) => /^(?:Disk|error \d+x|warning|messages|5 s ago)/.exec(line)?.[0]);

  test('is every line that is not normal, the newest result first and warnings last', () => {
    const warned = { call: call('read_log', { service: 'rooms' }), result: 'warning 2 s ago: Chart of patient 5980 has 50 pictures' };
    assert.deepEqual(readOpen(...routine, crash(3), full, crash(5), warned), ['error 5x', 'Disk', '5 s ago', 'messages', 'warning']);
  });

  test('stays there after a repair that has not helped, except for what this repair was about', () => {
    assert.deepEqual(readOpen(...routine, full, quietLogs), ['Disk', 'messages']);
    assert.deepEqual(readOpen(...routine, full, crash(3), { ...aside, result: STILL }), ['Disk', '5 s ago', 'messages']);
  });

  test('begins anew after a repair that has helped', () => {
    assert.deepEqual(readOpen(...routine, full, crash(3), aside), []);
    assert.deepEqual(readOpen(...routine, crash(3), aside, full), ['Disk']);
  });

  test('means that a repair is due, but not if there are only symptoms, clues and warnings', () => {
    const isDue = (...done: Parameters<typeof stepsOf>) => isRepairDue(stepsOf(...done));
    assert.deepEqual([isDue(...routine), isDue(...routine, { ...full, result: 'warning 2 s ago: Ticket 20049 was hard to read' }), isDue(...routine, full)], [false, false, true]);
  });
});
