import type { Decision, Step } from '../contract';
import { findObjection, limitCertainty } from './objections';
import { readCall, type Read } from './read-call';
import { isObject, toLine, toSentence } from './text';
import { pickArgs, understand } from './understand';

// The AI writes text. Here it becomes a decision that can be carried out, or a reason why not, which the AI gets to read.

export const LONGEST_SENTENCE = 140;
/** Enough to see what was wrong with an answer */
export const LONGEST_ANSWER = 160;

/** Small models sometimes write their answer into a text, or wrap it into a text once more. */
function parse(written: unknown): unknown {
  if (typeof written !== 'string') return written;
  try {
    return JSON.parse(written.slice(written.indexOf('{'), written.lastIndexOf('}') + 1));
  } catch {
    return undefined;
  }
}

/** 85, '85 %' and 0.85 */
function readShare(written: unknown): number {
  const share = Number(toLine(written).replace('%', '') || Number.NaN);
  return Math.round(share > 0 && share < 1 ? share * 100 : share);
}

/** `answer` holds the arguments of next_step as JSON, alone or somewhere in a longer text. */
export function readDecision(answer: string, steps: Step[]): Read<Decision> {
  const written = parse(answer);
  if (!isObject(written)) return { problem: 'Answer with next_step and fill in every field, each with one short sentence.' };
  const inner = parse(written.args), meant = understand(written.tool, { ...pickArgs(written), ...(isObject(inner) && inner) });
  const read = readCall(meant.tool, meant.args);
  if ('problem' in read) return read;

  const call = read.value, sure = readShare(written.sure), readSentence = (text: unknown) => toSentence(text, LONGEST_SENTENCE);
  const learned = steps.length > 0 ? readSentence(written.learned) : '', why = readSentence(written.why);
  // Whoever suspects nothing new still suspects the same.
  const suspect = readSentence(written.suspect) || (steps.at(-1)?.suspect ?? '');
  if (!suspect || !why || !(sure >= 0 && sure <= 100)) return { problem: 'Fill in suspect, why, and sure as a number from 0 to 100.' };
  // Models from China sometimes slip into their other language.
  if (/\p{Script=Han}/u.test(JSON.stringify([learned, suspect, why, call.args]))) return { problem: 'Write everything in English.' };

  const objection = findObjection(call, sure, steps);
  return objection ? { problem: objection } : { value: { learned, suspect, sure: limitCertainty(sure, steps), why, call } };
}

/** What an answer has asked for, as the AI has written it: the form can be what was wrong. */
export function quoteAnswer(answer: string): string {
  const written = parse(answer), { tool, args } = isObject(written) ? written : {}, inner = parse(args);
  const hasArgs = isObject(inner) && Object.keys(inner).length > 0;
  return toLine(tool ? `${toLine(tool)}${hasArgs ? ` ${JSON.stringify(inner)}` : ''}` : answer).slice(0, LONGEST_ANSWER);
}
