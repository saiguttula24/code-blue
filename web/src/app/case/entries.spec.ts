import type { Decision, RunEvent, Step } from '../../../../api/src/contract';
import { type CaseState, EMPTY_CASE, isRoutine, sayEffect, sayEntry, takeEvent } from './entries';

const decision = (suspect: string): Decision => ({
  learned: '',
  suspect,
  sure: 40,
  why: '',
  call: { tool: 'look_around', args: {} },
});
const step = (number: number, news: Partial<Step> = {}): Step => ({
  ...decision('the lab'),
  number,
  at: 0,
  gate: 'free',
  ok: true,
  result: 'all quiet',
  ...news,
});
const play = (...events: RunEvent[]): CaseState => events.reduce(takeEvent, EMPTY_CASE);

describe('the case file', () => {
  it('shows a thought as soon as it is there, and the result when the work is done', () => {
    const file = play(
      { type: 'thinking', number: 1 },
      { type: 'decided', number: 1, decision: decision('the lab') },
    );
    expect(file.entries[0].step).toBeUndefined();
    const done = takeEvent(file, { type: 'step', step: step(1) }, 0);
    expect(done.entries).toHaveLength(1);
    expect(done.entries[0].step?.result).toBe('all quiet');
  });

  it('knows since when the engineer thinks, until it has decided', () => {
    const file = takeEvent(EMPTY_CASE, { type: 'thinking', number: 1 }, 21_500);
    expect(file.thinkingSince).toBe(21_500);
    const decided: RunEvent = { type: 'decided', number: 1, decision: decision('the lab') };
    expect(takeEvent(file, decided, 23_000).thinkingSince).toBeUndefined();
  });

  it('remembers what the visitor has answered', () => {
    const file = play(
      { type: 'decided', number: 1, decision: decision('the lab') },
      { type: 'answered', number: 1, approved: false },
      { type: 'step', step: step(1, { gate: 'declined' }) },
    );
    expect(file.entries[0]).toMatchObject({ approved: false, step: { gate: 'declined' } });
  });

  it('knows the routine at the beginning, before and after it is done', () => {
    const file = play({ type: 'decided', number: 1, decision: decision('') });
    expect(isRoutine(file.entries[0])).toBe(true);
    expect(isRoutine({ number: 1, decision: decision(''), step: step(1, { by: 'routine' }) })).toBe(
      true,
    );
    expect(isRoutine({ number: 3, decision: decision('the lab') })).toBe(false);
  });
});

describe('the effect of a repair', () => {
  it('is what the check from outside says after it', () => {
    const result = 'Index is ready.\nThe check from outside finds nothing wrong any more.';
    expect(sayEffect(result)).toBe('The check from outside finds nothing wrong any more.');
  });

  it('tells what was taken back and what is still wrong, in one piece', () => {
    const result =
      'records runs 9.4 now.\nIt did not help, so 9.5 is back.\nThe check from outside still finds:\n- Lab: nothing works.\n- Doctors: slow.';
    expect(sayEffect(result)).toBe(
      'It did not help, so 9.5 is back. The check from outside still finds: Lab: nothing works. Doctors: slow.',
    );
  });

  it('is empty when nothing was repaired', () => {
    expect(sayEffect('Disk: 36 of 40 GB used')).toBe('');
  });
});

describe('a step for somebody who listens', () => {
  const repairing = play({ type: 'decided', number: 4, decision: decision('The lab is off.') });

  it('is the thought first, and then what came of it', () => {
    expect(sayEntry(repairing.entries[0])).toBe(
      'Step 4. The lab is off. 40% sure. Looks at the whole hospital.',
    );
    const result = 'The lab runs.\nThe check from outside finds nothing wrong any more.';
    const done = takeEvent(repairing, { type: 'step', step: step(4, { result }) }, 0);
    expect(sayEntry(done.entries[0])).toBe('The check from outside finds nothing wrong any more.');
  });

  it('does not change when a look around has only brought something to read', () => {
    const done = takeEvent(repairing, { type: 'step', step: step(4) }, 0);
    expect(sayEntry(done.entries[0])).toBe(sayEntry(repairing.entries[0]));
  });

  it('says who has stopped it', () => {
    const refused = step(4, { gate: 'refused', result: 'Not allowed: never' });
    const done = takeEvent(repairing, { type: 'step', step: refused }, 0);
    expect(sayEntry(done.entries[0])).toBe('The code did not allow it.');
  });
});
