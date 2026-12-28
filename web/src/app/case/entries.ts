import type { Decision, RunEvent, Step } from '../../../../api/src/contract';
import { sayCall } from '../../../../api/src/agent/words';

/** One thought of the engineer in the case file: what it learned, what it suspects, and what it does about it */
export interface Entry {
  number: number;
  decision: Decision;
  /** Missing as long as it is not done */
  step?: Step;
  /** The answer of the visitor, if it was a risky step */
  approved?: boolean;
}

export interface CaseState {
  entries: Entry[];
  /** Milliseconds, the clock of the hospital. Missing while the engineer works and does not think. */
  thinkingSince?: number;
}

export const EMPTY_CASE: CaseState = { entries: [] };

/** The first look around is a routine of the code, without a thought of the AI. */
export const isRoutine = ({ decision, step }: Entry): boolean =>
  step?.by === 'routine' || !decision.suspect;

/** The case file grows with every event of the run. */
export function takeEvent(file: CaseState, event: RunEvent, now: number): CaseState {
  const { entries } = file;
  const change = (number: number, news: Partial<Entry>) =>
    entries.map((entry) => (entry.number === number ? { ...entry, ...news } : entry));
  switch (event.type) {
    case 'thinking':
      return { entries, thinkingSince: now };
    case 'decided':
      return { entries: [...entries, { number: event.number, decision: event.decision }] };
    case 'answered':
      return { ...file, entries: change(event.number, { approved: event.approved }) };
    case 'step': {
      const { step } = event;
      const isKnown = entries.some(({ number }) => number === step.number);
      const all = isKnown
        ? change(step.number, { step })
        : [...entries, { number: step.number, decision: step, step }];
      return { entries: all };
    }
    case 'question':
      return file;
    case 'end':
      return { entries };
  }
}

/** What the check from outside has found after a repair, and what was taken back because it did not help */
export function sayEffect(result: string): string {
  const start = result.search(/^(It did not help|The check from outside)/m);
  return start < 0 ? '' : result.slice(start).replace(/\n(- )?/g, ' ');
}

/** Who has decided about a step, if it was not free */
export function sayVerdict({ step, approved }: Entry): string {
  if (step?.gate === 'refused') return 'The code did not allow it.';
  if (approved !== undefined) return approved ? 'You said yes.' : 'You said no.';
  return step?.gate === 'declined' ? 'Nobody answered, so it was not done.' : '';
}

/** For everybody who listens: first the thought and what is done about it, and then what came of it. */
export function sayEntry(entry: Entry): string {
  const { number, decision, step } = entry;
  if (isRoutine(entry)) return 'The engineer arrives and looks around.';
  const outcome = step && [sayVerdict(entry), sayEffect(step.result)].filter(Boolean).join(' ');
  return (
    outcome ||
    `Step ${number}. ${decision.suspect} ${decision.sure}% sure. ${sayCall(decision.call)}.`
  );
}
