import type { CaseFile, Step, ToolCall } from '../contract';
import { MOST_LOOKS } from './objections';
import { readCheck } from './outside-check';
import { findOpenLines, isRepairDue, listRepairs, sinceLastRepair, wasTakenBack } from './repairs';
import { isRepair, PROGRAMS, ROUTINE, TOOLS, writeCall } from './tools';
import { findMisfit, findUnusual } from './unusual';

// A small model walks in circles: it looks at the same things, keeps its first suspicion and forgets to repair. The code counts along and tells it.
// It only says what was looked at and what came out. What that means, and what to do, the AI decides.

/** Whose work people wait for at a place */
const WORKERS = new Map([
  ['Check-in', ['front-desk']],
  ['Waiting room', ['rooms']],
  ['Doctors', ['rooms', 'pharmacy']],
  ['Lab', ['messages', 'lab']],
  ['Pharmacy', ['pharmacy', 'rooms']],
]);
const MOST_PLACES = 4;
/** Lines that wait for a repair. They stand in full further up. */
const MOST_OPEN = 5;
const LONGEST_OPEN = 200;
const STUBBORN = 3;

/** Programs that are not normal in the newest overview, the worst one first */
function findFailing(steps: Step[]): string[] {
  const overview = steps.findLast(({ call }) => call.tool === 'look_around')?.result ?? '';
  return findUnusual(overview).map((line) => line.split(':')[0]!).filter((name) => Object.hasOwn(PROGRAMS, name));
}

/** The alarms, or whatever the check from outside has still found after a repair */
function listComplaints({ alarms, steps }: CaseFile): string[] {
  const checked = steps.findLast((step) => readCheck(step));
  return checked ? checked.result.split('\n').flatMap((line) => /^- (.+)/.exec(line)?.[1] ?? []) : alarms;
}

const lookAt = (names: string[]): ToolCall[] => names.flatMap((service): ToolCall[] => [{ tool: 'read_log', args: { service } }, { tool: 'check_service', args: { service } }]);

/** Where the trouble can be, in the order in which it makes sense to look */
function listPlaces(file: CaseFile): ToolCall[] {
  const failing = findFailing(file.steps), waitedFor = listComplaints(file).flatMap((complaint) => WORKERS.get(complaint.split(':')[0]!) ?? []);
  return [...lookAt(failing.slice(0, 2)), { tool: 'check_database', args: {} }, { tool: 'check_queue', args: {} }, ...lookAt([...failing.slice(2), ...waitedFor])];
}

/** Those of these places where nobody has looked yet, each one once */
function listUnseen(places: ToolCall[], steps: Step[]): ToolCall[] {
  const unseen = new Map(places.map((place) => [writeCall(place), place]));
  for (const { call } of steps) unseen.delete(writeCall(call));
  return [...unseen.values()];
}

/** Where the code looks if the AI does not say it: where the trouble can be, and after that everywhere else */
export const findNextPlace = (file: CaseFile): ToolCall => listUnseen([...listPlaces(file), ...lookAt(Object.keys(PROGRAMS))], file.steps)[0] ?? ROUTINE[0]!;

/** Looks that would only show the same once more */
function listExhausted(steps: Step[]): string[] {
  const looks = sinceLastRepair(steps).filter(({ call }) => TOOLS[call.tool].kind === 'look').map(({ call }) => writeCall(call));
  return [...new Set(looks)].filter((look) => looks.filter((other) => other === look).length >= MOST_LOOKS);
}

const readWords = (text: string) => new Set(text.toLowerCase().match(/[a-z]{4,}/g) ?? []);

function isAlike(one: string, other: string): boolean {
  const words = readWords(one), known = readWords(other);
  return words.size > 0 && [...words].filter((word) => known.has(word)).length >= Math.max(words.size, known.size) * 0.6;
}

/** How many times in a row the engineer has suspected the same, up to now */
function countSameSuspicion(steps: Step[]): number {
  const [newest = '', ...earlier] = steps.map(({ suspect }) => suspect).filter(Boolean).reverse();
  const other = earlier.findIndex((suspect) => !isAlike(suspect, newest));
  return newest ? 1 + (other < 0 ? earlier.length : other) : 0;
}

/** For every look since the last repair, whether it has shown something unusual. The routine does not count. */
function judgeLooks(steps: Step[]): boolean[] {
  const looks = sinceLastRepair(steps.slice(ROUTINE.length)).filter(({ call }) => TOOLS[call.tool].kind === 'look');
  return looks.map(({ result }) => findUnusual(result).length > 0);
}

/** What the check has said after a repair. The last one has helped, even if that took a while. */
const EFFECTS = { content: 'after that everything worked', better: 'after that it was better', same: 'no difference at first' };

function finishNow(steps: Step[]): string {
  const repairs = listRepairs(steps).map((step, index, { length }) => {
    const effect = index === length - 1 ? 'content' : readCheck(step);
    return `${writeCall(step.call)}${effect ? ` (${EFFECTS[effect]})` : ''}`;
  });
  return `Everything works again. Finish now. The cause says in plain words all that was broken, and where, like: "The printer of the front desk had no paper." Repairs: ${repairs.join(', ')}.`;
}

/** What the last repair has changed. Looks in between do not alter that, so it stays there until everything works or something else is repaired. */
function judgeRepair(steps: Step[]): string | undefined {
  const index = steps.findLastIndex(({ ok, call }) => ok && isRepair(call)), step = steps[index];
  if (!step) return undefined;
  // After the next look, the engineer may suspect the right thing already.
  if (wasTakenBack(step)) return step === steps.at(-1) ? 'What you have changed was not the cause, so it was set back. Suspect something else.' : undefined;
  const isRepeated = steps.slice(0, index).some(({ ok, call }) => ok && writeCall(call) === writeCall(step.call));
  if (isRepeated) return 'You have done your last repair before, and the trouble has come back. Something causes it again. Find out what, and stop that first.';
  const effect = readCheck(step) === 'better' ? 'Your last repair has made it better, but this was not enough.' : 'Your last repair has made no difference yet.';
  return `${effect} If the line of the runbook goes on after your repair, do its second part now. If not, something else is broken.`;
}

const COMPARE = 'Compare the lines marked |! with the runbook, one by one. If a line of the runbook fits, do now what it says.';

/** Whoever walks in circles gets to see once more what still waits for a repair. */
function compare(open: string[]): string {
  const lines = open.slice(0, MOST_OPEN).map((line) => `\n|! ${line.slice(0, LONGEST_OPEN)}`);
  return lines.length > 0 ? `${COMPARE} No repair has answered these yet:${lines.join('')}` : COMPARE;
}

/** `wasRejected`: the last answer could not be carried out. */
export function giveHints(file: CaseFile, wasRejected = false): string[] {
  const { steps } = file, last = steps.at(-1);
  if (last && readCheck(last) === 'content') return [finishNow(steps)];

  const looks = judgeLooks(steps), isQuiet = looks.length >= 2 && !looks.slice(-2).includes(true), isDue = isRepairDue(steps);
  const open = wasRejected || (isQuiet && isDue) ? findOpenLines(steps) : [], canCompare = looks.includes(true) || open.length > 0;
  const misfits = new Set(sinceLastRepair(steps).flatMap(({ result }) => findMisfit(result) ?? [])), same = countSameSuspicion(steps);
  const exhausted = listExhausted(steps).join(', '), unseen = listUnseen(listPlaces(file), steps).slice(0, MOST_PLACES).map(writeCall).join(', ');
  const hints = [
    judgeRepair(steps),
    misfits.size > 0 && `This does not fit together: ${[...misfits].join(' ')}`,
    canCompare && compare(open),
    isQuiet && !isDue && 'The last two looks have shown nothing unusual. Look somewhere else.',
    same >= STUBBORN && `You have suspected the same ${same} times. Repair it, or suspect something else.`,
    exhausted && `A third look would show the same once more, because nothing was changed: ${exhausted}.`,
    // Small models like to follow the last hint. Other places would lead away from the repair.
    unseen && !(isDue && open.length > 0) && `${canCompare ? 'Only if nothing in the runbook fits, look at one of these' : 'Not looked at yet'}: ${unseen}.`,
  ];
  return hints.filter((hint) => !!hint) as string[];
}
