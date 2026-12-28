import type { CaseFile, Decide, Decided, Decision } from '../contract';
import { findNextPlace } from './hints';
import type { AskModel } from './model';
import { readCheck } from './outside-check';
import { PROMPT, type Prompt, type Rejected } from './prompt';
import { quoteAnswer, readDecision } from './read-decision';
import { MOST_STEPS } from './tools';

/** The first answer, and one more try with the reason why it cannot be carried out */
const ATTEMPTS = 2;
/** After this many steps without a repair that has helped, a stronger model may decide one of them. */
const STUCK: readonly number[] = [7, 10];

const NO_ANSWER = 'The AI gave no answer that can be carried out';

/** The code looks at the next place, and with what it finds the AI gets another try. It never repairs anything. A person has to come only when no step is left. */
function decideWithoutAi(file: CaseFile): Decision {
  const last = file.steps.at(-1), known = { learned: '', suspect: last?.suspect || 'Nothing yet.', sure: last?.sure ?? 0 };
  const isLastStep = file.steps.length === MOST_STEPS - 1, isRepaired = !!last && readCheck(last) === 'content';
  if (isLastStep && !isRepaired) return { ...known, why: `${NO_ANSWER}, and no step is left.`, call: { tool: 'call_a_person', args: { reason: `${NO_ANSWER}.` } } };
  return { ...known, why: `${NO_ANSWER}, so the code looks at the next place.`, call: findNextPlace(file) };
}

const isStuck = ({ steps }: CaseFile) => STUCK.includes(steps.length) && !steps.some((step) => readCheck(step) === 'content');

export interface DecideOptions {
  /** A stronger and more expensive model. Without it, nobody else is asked. */
  askStronger?: AskModel;
  prompt?: Prompt;
}

/** One step of the engineer: the case file goes in, one checked decision comes out. */
export function createDecide(askModel: AskModel, { askStronger, prompt = PROMPT }: DecideOptions = {}): Decide {
  /** If the stronger model does not answer, that is no reason to let people wait. */
  const askForHelp = (...request: Parameters<AskModel>) => askStronger?.(...request).catch((error: unknown) => {
    console.error('The stronger model does not answer:', error);
    return undefined;
  });

  return async (file, signal) => {
    const began = performance.now(), earlier = file.steps.at(-1)?.rejected ?? [], rejected: Rejected = [];
    // If one of them was followed by a good answer, it is settled.
    const before = earlier.length === ATTEMPTS ? earlier : [];
    let units = 0;
    const answer = (decision: Decision, model: string, by?: Decided['by']): Decided => (
      { decision, model, units, thinking: Math.round(performance.now() - began), ...(by && { by }), ...(rejected.length > 0 && { rejected }) }
    );

    for (let attempt = 1; ; attempt++) {
      const request: Parameters<AskModel> = [
        [{ role: 'system', content: prompt.instructions }, { role: 'user', content: prompt.describeCase(file, [...before, ...rejected].slice(-ATTEMPTS)) }], prompt.answerWith, signal,
      ];
      const help = attempt === 1 && isStuck(file) ? await askForHelp(...request) : undefined, reply = help ?? await askModel(...request);
      const read = readDecision(reply.text, file.steps);
      units += reply.units;
      if ('value' in read) return answer(read.value, reply.model, help && 'second-opinion');
      rejected.push({ call: quoteAnswer(reply.text), reason: read.problem });
      if (attempt === ATTEMPTS) return answer(decideWithoutAi(file), reply.model);
    }
  };
}
