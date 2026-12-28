import type { CaseFile, Report, Step } from '../contract';
import { listRepairs } from './repairs';
import { isRepair } from './tools';
import { isTyped } from './unusual';
import { sayDone } from './words';

// The end of a run. Numbers, repairs and decisions come from the code. The AI may name the cause, but only with things that have come up in this run.

/** S-1201, log_level, 2.4, 48,112, 08:03:12 */
const WORDS = /[\p{L}\d]+(?:[-_.,:][\p{L}\d]+)*/gu;
/** Says where or what the cause is. The engineer must have come across the same thing, in whatever words. */
const SUBJECTS = [
  /front[- ]desk|check-in/i, /\brooms?\b|doctor/i, /\blab\b/i, /pharmacy/i, /database|records/i, /queue|messages?\b/i, /badge/i, /analyzer/i, /insurance/i, /kiosk/i,
  /release|update|version/i, /index/i, /disk/i, /password/i, /clock/i, /certificate/i, /memory/i, /address/i, /\block(?:s|ed)?\b/i, /network/i,
];
const NAME_OR_LINK = /\[[a-z ]+ \d+\]|https?:|www\.|@/i;

const plain = (text: string) => text.toLowerCase().replace(/(?<=\d),(?=\d{3})/g, '');
const readWords = (text: string) => plain(text).match(WORDS) ?? [];

/** What the engineer has read and done. Its own claims prove nothing, and neither does what a stranger has typed. */
function collectEvidence({ alarms, steps }: CaseFile): string {
  const done = steps.filter(({ call }) => call.tool !== 'finish').flatMap(({ call, result }) => [sayDone(call), ...result.split('\n')]);
  return [...alarms, ...done].filter((line) => !isTyped(line)).join('\n');
}

/** Whether a sentence names only numbers, things and places that have come up in this run */
export function isGrounded(sentence: string, file: CaseFile): boolean {
  const evidence = collectEvidence(file), seen = new Set(readWords(evidence));
  const quoted = [...sentence.matchAll(/"([^"]+)"/g)].map(([, words = '']) => plain(words));
  return !NAME_OR_LINK.test(sentence)
    && readWords(sentence).every((word) => !/[\d_]/.test(word) || seen.has(word))
    && quoted.every((words) => plain(evidence).includes(words))
    && SUBJECTS.every((subject) => !subject.test(sentence) || subject.test(evidence));
}

const COMMON = /^(?:after|always|before|every|never|other|should|their|there|these|those|where|which|while|without)$/;
/** 'releases' and 'release', 'crashed' and 'crashes' are the same. */
const readStems = (text: string) => (text.toLowerCase().match(/[a-z]{5,}/g) ?? []).filter((word) => !COMMON.test(word)).map((word) => word.slice(0, 5));

/** Advice has to belong to the cause, and must not recommend what has not helped in this run. */
export function isGoodAdvice(prevention: string, cause: string, { steps }: CaseFile): boolean {
  const useful = listRepairs(steps), stems = readStems(cause);
  const failed = steps.filter((step) => isRepair(step.call) && !useful.includes(step)).flatMap(({ call: { args } }) => args.setting ?? []);
  return !failed.some((setting) => prevention.includes(setting)) && readStems(prevention).some((stem) => stems.includes(stem));
}

const startSmall = (text: string) => text.charAt(0).toLowerCase() + text.slice(1);

type Counted = Pick<Report, 'outcome' | 'seconds' | 'affected' | 'harm' | 'model' | 'units'>;

export function writeReport(file: CaseFile, counted: Counted): Report {
  const { steps } = file, isRepaired = counted.outcome === 'repaired', repairs = listRepairs(steps).map(({ call }) => sayDone(call)), last = repairs.at(-1);
  const count = (gate: Step['gate']) => steps.filter((step) => step.gate === gate).length;
  const claim = isRepaired ? steps.findLast(({ call }) => call.tool === 'finish')?.call.args : undefined;
  const known = isRepaired && last ? `The engineer ${startSmall(last)}, and after that everything worked again.` : '';
  const cause = claim?.cause && isGrounded(claim.cause, file) ? claim.cause : known, prevention = claim?.prevention ?? '';
  return {
    ...counted, cause, prevention: isGrounded(prevention, file) && isGoodAdvice(prevention, cause, file) ? prevention : '',
    repairs: [...new Set(repairs)], steps: steps.length, approved: count('approved'), declined: count('declined'), refused: count('refused'),
  };
}
