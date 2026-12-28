import type { CaseFile, Step } from '../contract';
import { describeCase } from './prompt';
import { readCall } from './read-call';
import { LONGEST_ANSWER, LONGEST_SENTENCE } from './read-decision';
import { isObject, toLine, toSentence } from './text';
import { MOST_STEPS } from './tools';

// The case file comes from the browser of a visitor, who can write anything into it. Only what a real run can contain gets to the AI,
// in the form that our own loop gives it. What comes back is always one checked decision, so there is nothing else to win here.

/** One for every place where people wait */
const MOST_ALARMS = 5;
const LONGEST_ALARM = 120;
/** A tool answers with at most 900 characters, and the check from outside adds what is still wrong. */
const LONGEST_RESULT = 1500;
/** Bytes, because in some scripts every one of them can cost as much as an English word. The longest case of a real run had 3,800, and refused answers can add 1,500. */
const LONGEST_CASE = 6500;
/** For one step, the AI is asked twice. */
const MOST_REJECTED = 2;
const LONGEST_REASON = 300;
/** The answers to this very question can be refused as well, and then it gets longer. */
const LONGEST_REJECTED = Array.from({ length: MOST_REJECTED }, (_, index) => ({ call: `${index}`.padEnd(LONGEST_ANSWER), reason: ' '.repeat(LONGEST_REASON) }));
const GATES: Step['gate'][] = ['free', 'approved', 'declined', 'refused'];

const isText = (value: unknown, longest: number): value is string => typeof value === 'string' && value.length <= longest;
const isShare = (value: unknown): value is number => typeof value === 'number' && value >= 0 && value <= 100;

function readRejected(sent: unknown): Step['rejected'] {
  const answers = Array.isArray(sent) ? sent.slice(0, MOST_REJECTED).filter(isObject) : [];
  return answers.map(({ call, reason }) => ({ call: toLine(call).slice(0, LONGEST_ANSWER), reason: toLine(reason).slice(0, LONGEST_REASON) }));
}

function readStep(sent: unknown, index: number): Step | undefined {
  if (!isObject(sent) || !isObject(sent.call) || !isText(sent.result, LONGEST_RESULT) || !isShare(sent.sure)) return undefined;
  const call = readCall(sent.call.tool, sent.call.args), gate = GATES.find((name) => name === sent.gate);
  if ('problem' in call || !gate) return undefined;
  const result = sent.result.split('\n').map(toLine).filter(Boolean).join('\n'), suspect = toSentence(sent.suspect, LONGEST_SENTENCE);
  // The prompt needs no more than this.
  return { number: index + 1, at: 0, learned: '', suspect, sure: sent.sure, why: '', call: call.value, gate, ok: sent.ok === true, result, rejected: readRejected(sent.rejected) };
}

/** Nothing if this cannot be the case file of a run that still has a step left */
export function readCaseFile(sent: unknown): CaseFile | undefined {
  if (!isObject(sent) || !Array.isArray(sent.alarms) || !Array.isArray(sent.steps)) return undefined;
  if (sent.alarms.length > MOST_ALARMS || !sent.alarms.every((alarm) => isText(alarm, LONGEST_ALARM)) || sent.steps.length >= MOST_STEPS) return undefined;
  const steps = sent.steps.map(readStep).filter((step) => step !== undefined), file = { alarms: sent.alarms.map(toLine), steps };
  return steps.length === sent.steps.length && Buffer.byteLength(describeCase(file, LONGEST_REJECTED)) <= LONGEST_CASE ? file : undefined;
}
