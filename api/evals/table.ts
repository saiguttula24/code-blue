import type { Recording } from '../src/contract';
import type { Engineer } from './engineer';
import { isCauseRight } from './grade';

// Everything that the measuring prints

type Cell = string | number;
/** Numbers stand on the right. */
const pad = (cell: Cell, width: number) => (typeof cell === 'number' || /^[\d.]+ s$/.test(cell) ? String(cell).padStart(width) : String(cell).padEnd(width));
const print = (cells: Cell[], widths: number[]) => console.log(cells.map((cell, index) => pad(cell, widths[index] ?? 0)).join('  '));
const each = (sum: number, of: number, digits = 0) => (of > 0 ? Number((sum / of).toFixed(digits)) : 0);

export const isRepaired = ({ report }: Recording) => report.outcome === 'repaired';
const countDecisions = ({ steps }: Recording) => steps.filter(({ by }) => by !== 'routine').length;

/** 'code' if the AI has claimed something that the run does not prove, so that the code had to write the sentence */
function gradeCause({ breaks, steps, report: { cause } }: Recording): 'right' | 'wrong' | 'code' | '-' {
  if (!cause) return '-';
  if (steps.at(-1)?.call.args.cause !== cause) return 'code';
  return isCauseRight(cause, breaks) ? 'right' : 'wrong';
}

const COLUMNS = [37, 15, 5, 5, 5, 5, 3, 5];

/** asked: decisions of the AI. again: answers that could not be carried out. yes: questions to a person */
export const printHead = () => print(['case', 'result', ' time', 'asked', 'again', 'units', 'yes', 'cause', 'repairs'], COLUMNS);

export function printRun(run: Recording, answers: number, name = ''): void {
  const { outcome, seconds, units, approved, repairs } = run.report, decisions = countDecisions(run);
  const done = repairs.join(', ') || 'nothing', again = answers - decisions;
  print([run.id, outcome, `${seconds} s`, decisions, again, Math.round(units), approved, gradeCause(run), name ? `${name}: ${done}` : done], COLUMNS);
  for (const { number, rejected = [] } of run.steps) for (const { call, reason } of rejected) console.log(`  not carried out in step ${number}: ${call}: ${reason}`);
}

export interface Played {
  engineer: Engineer;
  runs: Recording[];
}

/** One column for every engineer */
export function printSummary(played: Played[]): void {
  const widths = [38, ...played.map(({ engineer }) => Math.max(engineer.name.length, 12) + 2)];
  const line = (title: string, value: (one: Played) => Cell) => print([title, ...played.map(value)], widths);
  const half = (values: number[]) => values.toSorted((a, b) => a - b)[Math.floor(values.length / 2)] ?? 0;
  const repaired = ({ runs }: Played) => runs.filter(isRepaired);

  console.log('');
  line('', ({ engineer }) => engineer.name);
  for (const [index, { id }] of (played[0]?.runs ?? []).entries()) {
    line(id, ({ runs }) => {
      const run = runs[index];
      return run ? `${isRepaired(run) ? 'yes' : 'NO '} ${countDecisions(run)}x ${run.report.seconds}s` : '';
    });
  }
  line('runs', ({ runs }) => runs.length);
  line('repaired', (one) => repaired(one).length);
  line('with the right cause', (one) => repaired(one).filter((run) => gradeCause(run) === 'right').length);
  line('seconds, half of the repairs need less', (one) => half(repaired(one).map(({ report }) => report.seconds)));
  line('decisions of the AI for a run', ({ runs }) => each(runs.reduce((sum, run) => sum + countDecisions(run), 0), runs.length, 1));
  line('answers asked again, all together', ({ engineer: { usage }, runs }) => usage.answers - runs.reduce((sum, run) => sum + countDecisions(run), 0));
  line('seconds for a decision', ({ engineer: { usage }, runs }) => each(usage.thinking / 1000, runs.reduce((sum, run) => sum + countDecisions(run), 0), 1));
  line('tokens in for an answer', ({ engineer: { usage } }) => each(usage.inputTokens, usage.answers));
  line('tokens out for an answer', ({ engineer: { usage } }) => each(usage.outputTokens, usage.answers));
  line('units for a run', ({ engineer: { usage }, runs }) => each(usage.units, runs.length));
  line('units, all together', ({ engineer: { usage } }) => Math.round(usage.units));
}
