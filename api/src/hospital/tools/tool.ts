import type { House } from '../house';
import type { Task } from '../kernel/task';
import type { Program } from '../network/program';

/** Works in the house and says in a few facts what has happened. Whatever stops it is an error with a helpful text. */
export type Tool = (house: House, args: Record<string, string>) => Task<string>;

/** Milliseconds for a look at something */
export const LOOK = 400;

/** Characters in one answer */
export const LONGEST = 900;
/** So many names an answer offers at most. A queue can hold hundreds of messages. */
const MOST_NAMES = 20;
const MINUTE = 60_000;

/** As many whole lines as fit. Half a line could show half of a name, and then nobody would hide it. */
export function fit(lines: string[]): string {
  let text = '';
  for (const line of lines) {
    if (text.length + line.length >= LONGEST) return text;
    text += text ? `\n${line}` : line;
  }
  return text;
}

export const list = (parts: string[]): string => parts.join(', ') || 'none';

export function groupBy<T>(all: readonly T[], kindOf: (one: T) => string): T[][] {
  const groups = new Map<string, T[]>();
  for (const one of all) {
    const group = groups.get(kindOf(one));
    if (group) group.push(one);
    else groups.set(kindOf(one), [one]);
  }
  return [...groups.values()];
}

export const countCrashes = ({ process }: Program, now: number): number => process.crashes.filter((at) => at > now - MINUTE).length;

/** Finds what somebody means, also without capitals or hyphens. Otherwise it says what there is to choose from. */
export function choose<T>(what: string, args: Record<string, string>, options: Iterable<readonly [string, T]>): T {
  const all = new Map(options);
  const wanted = (args[what] ?? '').trim();
  const plain = wanted.toLowerCase().replace(/[\s_]+/g, '-');
  for (const [name, option] of all) if (name.toLowerCase() === plain) return option;
  const problem = wanted ? `"${wanted}" does not fit for "${what}".` : `"${what}" is missing.`;
  if (all.size === 0) throw new Error(`${problem} There is nothing to choose from at the moment.`);
  const more = all.size > MOST_NAMES ? ` and ${all.size - MOST_NAMES} more` : '';
  throw new Error(`${problem} It can be: ${[...all.keys()].slice(0, MOST_NAMES).join(', ')}${more}.`);
}

/** Some tools ask a program for what they show or change. When it is down, they get no answer, like everybody else. */
export function needAnswerFrom({ name, process }: Program): void {
  if (process.state !== 'running') throw new Error(`${name}: ${process.state}, so it does not answer.`);
}
