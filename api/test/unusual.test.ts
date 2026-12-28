import assert from 'node:assert/strict';
import { before, describe, test } from 'node:test';
import initSqlJs, { type SqlJsStatic } from 'sql.js';
import { cases } from '../evals/cases';
import { carryOut, openBroken } from '../evals/play';
import { PROGRAMS } from '../src/agent/tools';
import { findUnusual } from '../src/agent/unusual';
import type { ToolCall } from '../src/contract';
import { openHospital } from '../src/hospital';
import { call } from './helpers/engineers';

// The code knows the words of the hospital's tools. If they change, this shows it.

let sqlite: SqlJsStatic;
before(async () => void (sqlite = await initSqlJs()));

const log = (service: string) => call('read_log', { service }), check = (service: string) => call('check_service', { service });
const LOOKS: ToolCall[] = [
  call('look_around'), call('recent_changes'), call('check_database'), call('check_queue'), call('test_connection', { from: 'lab', to: 'analyzer' }), call('test_connection', { from: 'rooms', to: 'pharmacy' }),
  ...Object.keys(PROGRAMS).flatMap((name) => [log(name), check(name)]),
];

/** Where a good engineer finds the proof, and the line that proves it */
const PROOFS: [id: string, where: ToolCall, line: RegExp][] = [
  ['crash-0', call('look_around'), /^pharmacy: stopped/],
  ['bad-release-0', log('front-desk'), /unexpected character/],
  ['bad-release-1', log('pharmacy'), /years old/],
  ['flood-0', check('front-desk'), /^Senders .*kiosk-3 \d{3}/],
  ['missing-index-0', call('check_database'), /^Slow search: .*SCAN patients/],
  ['full-disk-0', call('check_database'), /^Disk: /],
  ['full-disk-0', log('front-desk'), /disk is full/],
  ['stuck-report-0', call('check_database'), /^Lock: .*S-701/],
  ['old-password-0', log('messages'), /wrong password/],
  ['old-password-0', call('recent_changes'), /new password for user messages/],
  ['wrong-clock-1', check('pharmacy'), /^Clock /],
  ['poison-message-0', call('check_queue'), /L-47913/],
  ['expired-certificate-0', log('lab'), /certificate/],
  ['expired-certificate-0', call('test_connection', { from: 'lab', to: 'analyzer' }), /expired/],
  ['wrong-units-0', call('check_queue'), /^Held back/],
  ['wrong-address-0', check('pharmacy'), / address=10\.0\.9\.14/],
  ['wrong-address-1', call('test_connection', { from: 'lab', to: 'messages' }), /messages-test/],
  ['memory-leak-0', log('rooms'), /out of memory/],
  ['memory-leak-0', call('recent_changes'), /keep-charts from \d+ to all/],
];

test('on a normal day nothing is unusual, except for a harmless warning in a log', () => {
  for (const seed of [1, 2, 3]) {
    const hospital = openHospital({ seed, sqlite });
    hospital.run(45_000);
    for (const wanted of LOOKS) {
      const unusual = findUnusual(carryOut(hospital, wanted).text).filter((line) => !line.startsWith('warning '));
      assert.deepEqual(unusual, [], `${wanted.tool} ${Object.values(wanted.args)}`);
    }
  }
});

describe('the decisive line is marked', () => {
  for (const [id, where, line] of PROOFS) {
    test(`for ${id} in ${[where.tool, ...Object.values(where.args)].join(' ')}`, () => {
      const hospital = openBroken(cases.find((one) => one.id === id)!, sqlite);
      hospital.run(8000);
      const { text } = carryOut(hospital, where), unusual = findUnusual(text);
      assert.ok(unusual.some((found) => line.test(found)), `${text}\n\nmarked:\n${unusual.join('\n')}`);
    });
  }
});

test('the worst program comes first', () => {
  const overview = 'front-desk: up 9 s, 2.8 requests/s, 36% failed\nlab: up 5 h, 2.0 requests/s, 4% failed\nbadges: up 9 days, 7.0 requests/s, 61% failed\npharmacy: stopped';
  assert.deepEqual(findUnusual(overview).map((line) => line.split(':')[0]), ['pharmacy', 'badges', 'front-desk']);
});
