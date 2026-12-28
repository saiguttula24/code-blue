import type { Step, ToolCall } from '../contract';
import { readCheck } from './outside-check';
import { findOpenLines, isAbout, isRepairDue, sinceLastRepair } from './repairs';
import { toSentence } from './text';
import { isRepair } from './tools';
import { findUnusual } from './unusual';

// A decision can be well-formed and still make no sense after everything that was done before.

/** Nobody has seen enough of the hospital before this many steps, unless something has gone wrong on the way. */
const EARLIEST_SURRENDER = 6;
/** Below this it is a guess, and nobody repairs a hospital on a guess. */
const SURE_ENOUGH = 50;
/** A third look at the same place shows nothing new as long as nobody has changed anything. */
export const MOST_LOOKS = 2;
const LONGEST_FAILURE = 200;
/** So sure can somebody be at most who has not seen a line yet that proves something */
const MOST_WITHOUT_PROOF = 50;

const isSame = (one: ToolCall, other: ToolCall) => one.tool === other.tool && JSON.stringify(one.args) === JSON.stringify(other.args);

/** Says to the AI why it should decide something else. Nothing if its decision is fine. */
export function findObjection(call: ToolCall, sure: number, steps: Step[]): string | undefined {
  const same = steps.filter((step) => isSame(step.call, call));
  if (same.some(({ gate }) => gate === 'declined')) return 'A person has already said no to exactly this.';
  if (same.some(({ gate }) => gate === 'refused')) return 'Exactly this is not allowed, as you have read.';
  if (call.tool === 'finish') return objectToFinish(steps);
  if (call.tool === 'call_a_person') return objectToSurrender(steps);
  return isRepair(call) ? objectToRepair(call, sure, steps) : objectToLook(call, steps);
}

function objectToFinish(steps: Step[]): string | undefined {
  const last = steps.at(-1), checked = last && readCheck(last);
  if (!steps.some(({ call, ok }) => ok && isRepair(call))) return 'You have not repaired anything yet.';
  if (checked && checked !== 'content') return 'The check from outside has just said what is still wrong. Do something about it first.';
  return undefined;
}

function objectToSurrender(steps: Step[]): string | undefined {
  const isEarly = steps.length < EARLIEST_SURRENDER && steps.every(({ ok }) => ok);
  return isEarly ? 'It is too early to give up. Look at another place first.' : undefined;
}

function objectToLook(call: ToolCall, steps: Step[]): string | undefined {
  const times = sinceLastRepair(steps).filter((step) => isSame(step.call, call)).length;
  if (times < MOST_LOOKS) return undefined;
  return `You have looked at exactly this twice, and nothing was changed since. ${isRepairDue(steps) ? 'A repair is due now.' : 'Look somewhere else or repair something.'}`;
}

function objectToRepair(call: ToolCall, sure: number, steps: Step[]): string | undefined {
  const last = steps.at(-1), lastRepair = steps.findLast((step) => isRepair(step.call));
  if (last && readCheck(last) === 'content') return 'Everything works again, so nothing is left to repair. Finish now.';
  // Once something else was repaired, the same can make sense again.
  if (lastRepair && isSame(lastRepair.call, call)) {
    return lastRepair.ok ? 'You have just done exactly this, and it did not help. Do something else.' : `Exactly this has just failed. ${toSentence(lastRepair.result, LONGEST_FAILURE)}`;
  }
  if (call.tool === 'roll_back' && !hasNewRelease(call, steps)) return `No new release runs at ${call.args.service}, so going back cannot help.`;
  // Once the proof is there, it does not matter how sure the AI feels.
  const isProven = findOpenLines(steps).some((line) => isAbout(call, line));
  return sure < SURE_ENOUGH && !isProven ? `You are only ${sure} % sure. Look for proof before you repair anything.` : undefined;
}

/** A release that has worked for hours is not to blame for a trouble that has just begun. And going back twice leads to one that nobody has asked for. */
function hasNewRelease(call: ToolCall, steps: Step[]): boolean {
  const changes = steps.find((step) => step.call.tool === 'recent_changes'), hasGoneBack = steps.some((step) => step.ok && isSame(step.call, call));
  return !hasGoneBack && (!changes || findUnusual(changes.result).some((line) => line.includes(` ${call.args.service}: release `)));
}

/** Small models are always 80 % sure. Without a line in a log or a check that proves something, nobody can be. How often a program fails is only a symptom. */
export function limitCertainty(sure: number, steps: Step[]): number {
  const last = steps.at(-1), looks = sinceLastRepair(steps).filter(({ call }) => call.tool !== 'recent_changes');
  const isProven = looks.some(({ result }) => findUnusual(result).some((line) => !/% failed/.test(line)));
  return isProven || (last && readCheck(last) === 'content') ? sure : Math.min(sure, MOST_WITHOUT_PROOF);
}
