import type { Step, ToolCall } from '../contract';
import { readCheck } from './outside-check';
import { isRepair, ROUTINE, writeCall } from './tools';
import { findUnusual } from './unusual';

// Which repairs have changed something, how to take back a guess that has not helped, and what still waits for a repair.

const TAKEN_BACK = 'It did not help, so';

export const sinceLastRepair = (steps: Step[]): Step[] => steps.slice(steps.findLastIndex(({ call, ok }) => ok && isRepair(call)) + 1);

/** Whether a line names exactly what a repair is about: this message, this session, this setting. That it is about the same program says too little. */
export function isAbout({ args: { service, ...others } }: ToolCall, line: string): boolean {
  const [thing] = Object.values(others);
  return !!thing && line.includes(thing);
}

/** Whether nothing in this run speaks for this value. Then the change was only an attempt. Logs do not count, strangers can write into them. */
function isGuess({ service, setting, value = '' }: ToolCall['args'], steps: Step[]): boolean {
  const read = steps.filter(({ call }) => call.tool !== 'read_log').map(({ result }) => result).join('\n');
  const wasChangedLately = read.includes(`${service}: ${setting} from `), isNumber = /^\d+(?: \w+)?$/.test(value);
  return !wasChangedLately && (isNumber || !read.includes(value));
}

export interface Undo {
  call: ToolCall;
  says: string;
}

/**
 * How to take back a guess at a setting that has not helped. Everything else stays as it is, because the check can still find the same after a
 * right repair: when it was the first of two halves, or when something else is broken as well. Above all, no release comes back that a person has just sent away.
 */
export function findUndo({ tool, args }: ToolCall, result: string, steps: Step[]): Undo | undefined {
  const before = /, before it was (.+)\.$/m.exec(result)?.[1];
  if (tool !== 'change_setting' || !before || !isGuess(args, steps)) return undefined;
  return { call: { tool, args: { ...args, value: before } }, says: `${TAKEN_BACK} ${args.setting} was set back to ${before}.` };
}

export const wasTakenBack = ({ result }: Step) => result.split('\n').some((line) => line.startsWith(TAKEN_BACK));

/** The tools say it when there was nothing to repair. */
const NOTHING_TO_REPAIR = /was right already|was still valid|^No \w+ are missing/m;

/** What has changed the hospital for good. A restart that did not help counts only as the last repair, because some help late. */
export function listRepairs(steps: Step[]): Step[] {
  const done = steps.filter(({ call, ok }) => ok && isRepair(call)), last = done.at(-1);
  const isUselessRestart = (step: Step) => step.call.tool === 'restart' && step !== last && readCheck(step) === 'same';
  return done.filter((step) => !wasTakenBack(step) && !NOTHING_TO_REPAIR.test(step.result) && !isUselessRestart(step));
}

/** There are warnings on a normal day too. */
const isWarning = (line: string) => line.startsWith('warning ');

/** The lines that are not normal and that no repair has answered yet: read since the last one that has helped, and not about what was repaired. The newest come first. */
export function findOpenLines(steps: Step[]): string[] {
  const repairs = steps.filter(({ call, ok }) => ok && isRepair(call)), helped = steps.findLastIndex((step) => repairs.includes(step) && readCheck(step) !== 'same');
  // Of two looks at the same place, the newer one counts.
  const looks = new Map(steps.slice(helped + 1).filter(({ call }) => !isRepair(call)).map((step) => [writeCall(step.call), step]));
  const lines = [...looks.values()].sort((one, other) => other.number - one.number).flatMap(({ result }) => findUnusual(result));
  return lines.filter((line) => !repairs.some(({ call }) => isAbout(call, line))).sort((one, other) => Number(isWarning(one)) - Number(isWarning(other)));
}

/** Whether enough was found to repair something, instead of looking at more places. The routine shows only symptoms and clues. */
export const isRepairDue = (steps: Step[]): boolean => findOpenLines(steps.slice(ROUTINE.length)).some((line) => !isWarning(line));
