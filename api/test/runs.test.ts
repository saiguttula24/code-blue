import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { before, describe, test } from 'node:test';
import initSqlJs, { type SqlJsStatic } from 'sql.js';
import { cases } from '../evals/cases';
import { playCase } from '../evals/play';
import type { Decide, Measuring, Recording } from '../src/contract';
import { namesIn } from '../src/hospital/records/town';

// What the website plays. The files come from `npm run evals -- --save`.
const RUNS = join(__dirname, '../../web/public/runs'), OVERVIEW = 'measuring.json';
const read = <T>(file: string) => JSON.parse(readFileSync(join(RUNS, file), 'utf8')) as T;
const saved = cases.map(({ id }) => `${id}.json`).filter((file) => existsSync(join(RUNS, file))), recordings = saved.map((file) => ({ file, recording: read<Recording>(file) }));

describe('the saved runs', { skip: recordings.length === 0 && 'nothing is saved yet' }, () => {
  let sqlite: SqlJsStatic;
  before(async () => void (sqlite = await initSqlJs()));

  test('are all in the overview, with the same result', () => {
    const { results, script } = read<Measuring>(OVERVIEW), byId = new Map(results.map((result) => [result.id, result]));
    assert.equal(results.length, recordings.length);
    assert.deepEqual(script.map(({ id }) => id).sort(), results.map(({ id }) => id).sort());
    for (const { file, recording: { id, breaks, report } } of recordings) {
      assert.equal(file, `${id}.json`);
      assert.deepEqual(byId.get(id), { id, breaks, report });
    }
  });

  test('contain no name of a patient', () => {
    for (const { recording } of recordings) assert.deepEqual(namesIn(JSON.stringify(recording)), [], recording.id);
  });

  for (const { recording } of recordings) {
    test(`${recording.id} ends the same way in a hospital with other people`, async () => {
      const again: Decide = async ({ steps }) => {
        const next = recording.steps[steps.length];
        if (!next) throw new Error('The saved run is over');
        return { decision: next, model: recording.report.model, units: 0, thinking: next.thinking };
      };
      const { report } = await playCase({ ...recording, seed: recording.seed + 1000 }, again, sqlite);
      assert.deepEqual([report.outcome, report.repairs], [recording.report.outcome, recording.report.repairs]);
    });
  }
});
