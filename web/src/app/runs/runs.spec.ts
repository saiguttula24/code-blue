import { TestBed } from '@angular/core/testing';
import type { CaseFile, Problem } from '../../../../api/src/contract';
import { Api, ApiError } from './api';
import { Runs } from './runs';

const file: CaseFile = { alarms: [], steps: [] };
const { signal } = new AbortController();

/** An API that lets a run begin and then refuses the first step for this reason */
async function meetProblem(reason: Problem['reason']): Promise<Runs> {
  const api: Partial<Api> = {
    getStatus: async () => ({ available: true, left: 3, broken: 0, repaired: 0 }),
    startRun: async () => ({ pass: 'pass', left: 2 }),
    decide: () => Promise.reject(new ApiError('Sorry.', reason)),
  };
  TestBed.configureTestingModule({ providers: [{ provide: Api, useValue: api }] });
  vi.stubGlobal('fetch', () => Promise.reject(new Error('no files here')));
  const runs = TestBed.inject(Runs);
  await runs.load();
  const engineer = await runs.callEngineer([{ fault: 'crash' }], signal);
  expect(engineer?.kind).toBe('live');
  await expect(engineer?.decide(file, signal)).rejects.toThrow('Sorry.');
  return runs;
}

describe('the live AI', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('is not called again after the free amount was used up in the middle of a run', async () => {
    expect((await meetProblem('used-up')).isLive()).toBe(false);
  });

  it('gets another chance when it only did not answer', async () => {
    expect((await meetProblem('failed')).isLive()).toBe(true);
  });
});
