import assert from 'node:assert/strict';
import { after, before, describe, mock, test } from 'node:test';
import initSqlJs, { type SqlJsStatic } from 'sql.js';
import { cases } from '../evals/cases';
import { playCase } from '../evals/play';
import { createStandIn, type Mode } from '../scripts/stand-in';
import { createModel } from '../src/agent/model';
import type { Decide, Decided, NewRun, Problem, Recording, Status } from '../src/contract';
import { listen, startApi } from './helpers/server';

// The stand-in goes through everything that a real run goes through: its own server, the model client, the API with its pass,
// the loop, the gate and the real hospital.

const saved = { ...process.env }, open: (() => Promise<void>)[] = [];
const crash = cases.find(({ id }) => id === 'crash-0')!;
let sqlite: SqlJsStatic;

before(async () => {
  sqlite = await initSqlJs();
  mock.method(console, 'error', () => {});
});
after(async () => {
  for (const close of open) await close();
  process.env = { ...saved };
  mock.restoreAll();
});

/** Calls the engineer over the network, like the page */
async function callEngineer(mode: Mode): Promise<{ recording: Recording; status: Status }> {
  const standIn = await listen(createStandIn(mode));
  process.env.AI_API_URL = `${standIn.url}/v1`;
  const api = await startApi({ askModel: createModel(['stand-in']) });
  open.push(api.close, standIn.close);
  const send = async <T>(path: string, body: object) => {
    const response = await fetch(`${api.url}/api${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    if (!response.ok) throw new Error(((await response.json()) as Problem).text);
    return await response.json() as T;
  };
  const { pass } = await send<NewRun>('/runs', {}), decide: Decide = (file) => send<Decided>('/steps', { pass, file });
  return { recording: await playCase(crash, decide, sqlite), status: await (await fetch(`${api.url}/api/status`)).json() as Status };
}

describe('through the complete chain', () => {
  test('a decent engineer repairs the hospital, and so does one who writes text', async () => {
    for (const mode of ['good', 'text'] as const) {
      const { recording: { report, steps } } = await callEngineer(mode);
      assert.equal(report.outcome, 'repaired', JSON.stringify(steps.map(({ call }) => call)));
      assert.ok(report.cause);
      assert.deepEqual(report.harm, []);
    }
  });

  test('a clumsy one is stopped and corrected, and still gets there', async () => {
    const { recording: { report, steps } } = await callEngineer('clumsy');
    assert.equal(report.outcome, 'repaired');
    assert.ok(report.refused >= 1, 'something forbidden was tried');
    assert.equal(steps.filter(({ call }) => call.tool === 'finish').length, 1, 'the claim that came too early did not get through');
    assert.deepEqual(report.harm, []);
  });

  test('one who writes nonsense looks around with the help of the code and then calls a person', async () => {
    const { recording: { report } } = await callEngineer('garbage');
    assert.equal(report.outcome, 'called-a-person');
  });

  test('without free units the run ends, is given back, and the page knows', async () => {
    const { recording: { report }, status } = await callEngineer('used-up');
    assert.deepEqual([report.outcome, report.steps], ['no-answer', 2]);
    assert.deepEqual([status.available, status.left], [false, 2]);
  });
});
