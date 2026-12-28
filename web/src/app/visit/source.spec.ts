import type { Engineer } from '../runs/runs';
import { explainSource } from './source';

const live = { kind: 'live' } as Engineer;
const saved = { kind: 'saved', recording: { date: '2026-12-28' } } as Engineer;

describe('where the words of the engineer came from', () => {
  it('says how many live runs are left', () => {
    expect(explainSource(live, 1)).toContain('You have 1 more live run today.');
    expect(explainSource(live, 0)).toContain('There is no live run left for you today');
  });

  it('does not say that the AI decided everything when it has stopped answering', () => {
    expect(explainSource(live, 1, true)).toMatch(/^This run was live until the AI stopped/);
  });

  it('says when the AI has written what was played again', () => {
    expect(explainSource(saved, 2)).toMatch(/^This was a saved run\. .* on 28 December 2026\./);
  });

  it('says why somebody who wanted a live run got a saved one', () => {
    expect(explainSource(saved, 0)).toContain('because the live AI is not available to you');
  });
});
