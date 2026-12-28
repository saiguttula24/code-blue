import assert from 'node:assert/strict';
import { test } from 'node:test';
import { VARIANTS } from '../evals/variants';
import type { CaseFile } from '../src/contract';
import { call, ROLL_BACK } from './helpers/engineers';
import { stepsOf } from './helpers/models';

test('an engineer who has to do without the runbook never hears of one, so that the comparison is fair', () => {
  const looks = [{ call: call('look_around') }, { call: call('recent_changes') }], found = { call: call('read_log', { service: 'lab' }), result: 'error 7x, last one 1 s ago: Sample not tested' };
  const cases: CaseFile[] = [
    [...looks, found], [...looks, { call: ROLL_BACK, result: 'The check from outside still finds:\n- Lab: 9 people wait.' }], [...looks, { call: ROLL_BACK, result: 'The check from outside finds less than before, but still:\n- Lab: 2 people wait.' }],
  ].map((steps) => ({ alarms: ['Lab: 9 people wait.'], steps: stepsOf(...steps) }));
  const readAll = (name: string) => cases.map((file) => VARIANTS[name]!.instructions + VARIANTS[name]!.describeCase(file, []));

  for (const text of readAll('main')) assert.match(text.split('Hints:')[1]!, /the runbook/);
  for (const text of readAll('no-runbook')) assert.doesNotMatch(text, /runbook/i);
  for (const text of readAll('no-hints')) assert.doesNotMatch(text, /Hints:/);
});
