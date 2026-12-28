import type { CaseFile, Recording, Result, Step } from '../../../../api/src/contract';
import { findGoodRun, findSaved, loadRun, playAgain } from './saved';

const step = (number: number, news: Partial<Step> = {}) =>
  ({
    number,
    learned: `learned ${number}`,
    suspect: 'the lab',
    sure: 40,
    why: 'to see',
    call: { tool: 'look_around', args: {} },
    at: number * 1000,
    gate: 'free',
    ok: true,
    result: 'all quiet',
    thinking: 1500,
    ...news,
  }) as Recording['steps'][number];

const recording = {
  steps: [step(1), step(2, { gate: 'approved' }), step(3)],
  report: { model: 'some-model' },
} as Recording;

const fileWith = (...steps: Step[]): CaseFile => ({ alarms: [], steps });
const { signal } = new AbortController();
const atOnce = async () => undefined;

describe('a saved run', () => {
  it('gives its decisions again, one after the other', async () => {
    const decide = playAgain(recording, atOnce);
    expect((await decide(fileWith(), signal)).decision.learned).toBe('learned 1');
    expect((await decide(fileWith(step(1)), signal)).decision.learned).toBe('learned 2');
  });

  it('thinks as long as it did then', async () => {
    const waited: number[] = [];
    await playAgain(recording, async (milliseconds) => void waited.push(milliseconds))(
      fileWith(),
      signal,
    );
    expect(waited).toEqual([1500]);
  });

  it('stops where the visitor says no and the saved run went on after a yes', async () => {
    const declined = fileWith(step(1), step(2, { gate: 'declined' }));
    await expect(playAgain(recording, atOnce)(declined, signal)).rejects.toMatchObject({
      why: 'declined',
    });
  });

  it('stops when all of its steps are used', async () => {
    const all = fileWith(step(1), step(2, { gate: 'approved' }), step(3));
    await expect(playAgain(recording, atOnce)(all, signal)).rejects.toMatchObject({ why: 'over' });
  });

  it('ends at once when the visitor leaves', async () => {
    const leaving = new AbortController();
    const decision = playAgain(recording)(fileWith(), leaving.signal);
    leaving.abort(new Error('left'));
    await expect(decision).rejects.toThrow('left');
  });
});

describe('finding a saved run', () => {
  const results = [
    { id: 'crash-1', breaks: [{ fault: 'crash', variant: 1 }] },
    {
      id: 'crash-0+flood-1',
      breaks: [
        { fault: 'crash', variant: 0 },
        { fault: 'flood', variant: 1 },
      ],
    },
  ] as Result[];

  it('needs the same form of the same break', () => {
    expect(findSaved(results, [{ fault: 'crash', variant: 1 }])?.id).toBe('crash-1');
    expect(findSaved(results, [{ fault: 'crash', variant: 0 }])).toBeUndefined();
  });

  it('does not care about the order of two breaks', () => {
    expect(
      findSaved(results, [
        { fault: 'flood', variant: 1 },
        { fault: 'crash', variant: 0 },
      ])?.id,
    ).toBe('crash-0+flood-1');
  });

  it('finds one that went well, if possible with the same break', () => {
    const run = (id: string, fault: string, outcome: string) =>
      ({ id, breaks: [{ fault }], report: { outcome, harm: [] } }) as unknown as Result;
    const runs = [
      run('flood-0', 'flood', 'repaired'),
      run('crash-0', 'crash', 'no-answer'),
      run('crash-1', 'crash', 'repaired'),
    ];
    expect(findGoodRun(runs, [{ fault: 'crash' }])?.id).toBe('crash-1');
    expect(findGoodRun(runs, [{ fault: 'full-disk' }])?.id).toBe('flood-0');
  });

  it('does not take the start page for a run', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response('<!doctype html><title>Code Blue</title>'),
    );
    await expect(loadRun('measuring.json')).rejects.toThrow();
    vi.restoreAllMocks();
  });
});
