import type { Report, Step } from '../../../../api/src/contract';
import type { Entry } from '../case/entries';
import type { Ending } from '../visit/visit';
import { sayCost, sayDecisions, sayEnding } from './words';

const report = (news: Partial<Report> = {}): Report => ({
  outcome: 'repaired',
  cause: 'The index was gone.',
  prevention: '',
  repairs: [],
  seconds: 47,
  steps: 7,
  approved: 0,
  declined: 0,
  refused: 0,
  affected: 9,
  harm: [],
  model: '@cf/zai-org/glm-4.7-flash and @cf/openai/gpt-oss-120b',
  units: 100,
  ...news,
});
const titleOf = (ending: Omit<Ending, 'problems'>) => sayEnding({ ...ending, problems: [] }).title;

describe('the words at the end of a case', () => {
  it('say how long the repair took, and what it was', () => {
    expect(sayEnding({ report: report(), problems: [] })).toEqual({
      title: 'Repaired in 47 seconds.',
      text: 'The index was gone.',
    });
  });

  it('do not call it repaired when something was lost', () => {
    const { title, text } = sayEnding({
      report: report({ harm: ['Four results are lost.'] }),
      problems: [],
    });
    expect(title).not.toContain('Repaired');
    expect(text).toBe('Four results are lost.');
  });

  it('tell apart why it did not work', () => {
    const failed = report({ outcome: 'no-answer' });
    expect(titleOf({ report: failed })).toBe('Not repaired.');
    expect(titleOf({ report: failed, because: 'declined' })).toBe('You said no.');
    expect(titleOf({ report: failed, because: 'over' })).toBe('Not this time.');
    expect(titleOf({ because: 'no-engineer' })).toBe('Nobody came.');
    expect(titleOf({ report: report({ outcome: 'called-a-person' }) })).toBe('It gave up.');
  });

  it('pass on what the server says when the AI is gone', () => {
    const note = 'The free amount is used up.';
    const failed = report({ outcome: 'no-answer' });
    expect(sayEnding({ report: failed, because: 'no-ai', note, problems: [] }).text).toBe(
      'The free amount is used up. The hospital is still broken.',
    );
  });

  it('count the decisions of the visitor, and the questions without an answer', () => {
    const entry = (gate: Step['gate'], approved?: boolean) =>
      ({ step: { gate }, approved }) as Entry;
    const [yes, no, silence] = [
      entry('approved', true),
      entry('declined', false),
      entry('declined'),
    ];
    expect(sayDecisions([entry('free')])).toBe('Nothing was risky enough to ask you.');
    expect(sayDecisions([entry('free'), yes, no, no])).toBe(
      'You said yes once. You said no twice.',
    );
    expect(sayDecisions([silence])).toBe('One question got no answer.');
  });

  it('name the price of the run and who has thought', () => {
    expect(sayCost(report())).toBe(
      '7 steps with glm-4.7-flash and gpt-oss-120b, 100 units. At 0.011 dollars for 1,000 units that is 0.0011 dollars.',
    );
  });

  it('do not name a price when the server has not said how much was used', () => {
    expect(sayCost(report({ units: 0 }))).toBe('7 steps with glm-4.7-flash and gpt-oss-120b.');
  });
});
