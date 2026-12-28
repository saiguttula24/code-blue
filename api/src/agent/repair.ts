import type { CaseFile, Check, Decide, Decided, Decision, Question, Report, RunEvent, Snapshot, Step, ToolCall, ToolResult } from '../contract';
import { createGate } from './gate';
import { checkPatiently, describeCheck, isBetter, isContent } from './outside-check';
import { findUndo } from './repairs';
import { writeReport } from './report';
import { isRepair, MOST_STEPS, ROUTINE } from './tools';

export interface RepairOptions {
  hospital: {
    use(call: ToolCall): Promise<ToolResult>;
    check(): Promise<Check>;
    snapshot(): Promise<Pick<Snapshot, 'alarms' | 'affected'>>;
  };
  decide: Decide;
  /** A person says yes or no. The signal ends the question. */
  ask: (question: Question, signal: AbortSignal) => Promise<{ approved: boolean }>;
  onEvent: (event: RunEvent) => void;
  /** Milliseconds, the clock of the hospital */
  now: () => number;
  signal: AbortSignal;
  /** Lets time pass. Needed only for a hospital whose clock does not go by itself. */
  wait?: (milliseconds: number) => Promise<unknown>;
}

/** With the milliseconds that the AI needed for it */
export type TimedStep = Step & { thinking: number };

/** The connection to the AI can break off for a moment. */
const ATTEMPTS = 2;

/** The engineer looks, decides and repairs until the hospital works again, a person has to come, or all steps are used up. */
export async function repair(options: RepairOptions): Promise<{ report: Report; steps: TimedStep[] }> {
  const { hospital, onEvent, now, signal } = options;
  signal.throwIfAborted();
  const calledAt = now(), { alarms } = await hospital.snapshot();
  const steps: TimedStep[] = [], file: CaseFile = { alarms: alarms.map(({ text }) => text), steps };
  const models = new Set<string>();
  let units = 0;

  const pass = createGate({
    carryOut: (call) => carryOut(call, steps, options),
    ask: (question, outOfTime) => askPerson(question, steps.length + 1, outOfTime, options),
  });

  async function take(decision: Decision, thinking: number, more: Pick<Step, 'by' | 'rejected'>): Promise<void> {
    const number = steps.length + 1;
    onEvent({ type: 'decided', number, decision });
    const passed = await pass(decision);
    signal.throwIfAborted();
    const step: Step = { ...decision, ...passed, number, at: now() - calledAt, ...more };
    steps.push({ ...step, thinking });
    onEvent({ type: 'step', step });
  }

  for (const call of ROUTINE) await take({ learned: '', suspect: '', sure: 0, why: '', call }, 0, { by: 'routine' });
  while (steps.length < MOST_STEPS && !isOver(steps.at(-1))) {
    onEvent({ type: 'thinking', number: steps.length + 1 });
    const decided = await decideNext(file, options);
    if (!decided) break;
    const { decision, model, thinking, by, rejected } = decided;
    units += decided.units;
    models.add(model);
    await take(decision, thinking, { ...(by && { by }), ...(rejected && { rejected }) });
  }

  const isWithPerson = isOver(steps.at(-1)) && steps.at(-1)?.call.tool === 'call_a_person';
  const check = isWithPerson ? await hospital.check() : await checkFromOutside(options);
  const report = writeReport(file, {
    outcome: isWithPerson ? 'called-a-person' : isContent(check) ? 'repaired' : 'no-answer',
    seconds: Math.round((now() - Math.min(calledAt, ...alarms.map(({ since }) => since))) / 1000),
    affected: (await hospital.snapshot()).affected, harm: check.harm, model: [...models].join(' and '), units: Math.round(units * 10) / 10,
  });
  onEvent({ type: 'end', report });
  return { report, steps };
}

const isOver = (step: Step | undefined) => !!step?.ok && (step.call.tool === 'finish' || step.call.tool === 'call_a_person');

/** Nothing if the AI cannot be reached. Why, only the one knows who has handed in `decide`. */
async function decideNext(file: CaseFile, { decide, signal }: RepairOptions): Promise<Decided | undefined> {
  for (let attempt = 1; attempt <= ATTEMPTS; attempt++) {
    try {
      return await decide({ ...file, steps: [...file.steps] }, signal);
    } catch {
      signal.throwIfAborted();
    }
  }
  return undefined;
}

async function askPerson(question: Question, number: number, outOfTime: AbortSignal, { ask, onEvent, signal }: RepairOptions): Promise<{ approved: boolean }> {
  onEvent({ type: 'question', number, question });
  const { approved } = await orBreakOff(ask(question, AbortSignal.any([signal, outOfTime])), signal);
  onEvent({ type: 'answered', number, approved });
  return { approved };
}

async function carryOut(call: ToolCall, steps: Step[], options: RepairOptions): Promise<ToolResult> {
  const { hospital } = options;
  if (call.tool === 'call_a_person') return { ok: true, text: 'A person takes over.', private: [] };
  if (call.tool === 'finish') {
    const check = await checkFromOutside(options);
    return { ok: isContent(check), text: describeCheck(check), private: [] };
  }
  if (isRepair(call)) return carryOutRepair(call, steps, options);

  const result = await hospital.use(call), hasRepaired = steps.some((step) => step.ok && isRepair(step.call));
  // A repair can need longer than the check has waited. Then the engineer hears about it after one of the next looks.
  const check = hasRepaired ? await hospital.check() : undefined;
  return check && isContent(check) ? addTo(result, describeCheck(check)) : result;
}

/** Whether it has helped, the engineer hears at once. A guess that has not is taken back, so that nothing wrong stays behind. */
async function carryOutRepair(call: ToolCall, steps: Step[], options: RepairOptions): Promise<ToolResult> {
  const { hospital } = options, before = await hospital.check(), result = await hospital.use(call);
  if (!result.ok) return result;
  const after = await checkFromOutside(options), undo = isBetter(after, before) ? undefined : findUndo(call, result.text, steps);
  if (undo) await hospital.use(undo.call);
  return addTo(result, ...(undo ? [undo.says] : []), describeCheck(after, before));
}

const addTo = (result: ToolResult, ...lines: string[]): ToolResult => ({ ...result, text: [result.text, ...lines].join('\n') });

const checkFromOutside = ({ hospital, now, wait = pause, signal }: RepairOptions) => checkPatiently({
  look: () => hospital.check(), now,
  async wait(milliseconds) {
    await wait(milliseconds);
    signal.throwIfAborted();
  },
});

const pause = (milliseconds: number) => new Promise((resolve) => setTimeout(resolve, milliseconds));

/** Ends as soon as the run is broken off, whatever the work is waiting for */
const orBreakOff = <T>(work: Promise<T>, signal: AbortSignal) => new Promise<T>((resolve, reject) => {
  const breakOff = () => reject(signal.reason);
  if (signal.aborted) return breakOff();
  signal.addEventListener('abort', breakOff, { once: true });
  work.then(resolve, reject);
});
