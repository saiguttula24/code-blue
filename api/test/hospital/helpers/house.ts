import initSqlJs, { type SqlJsStatic } from 'sql.js';
import type { Break, Hospital, ToolCall, ToolResult } from '../../../src/contract';
import { FAULTS, openHospital } from '../../../src/hospital';

let sqlite: SqlJsStatic;

/** Has to run once before the first hospital opens */
export async function loadSqlite(): Promise<SqlJsStatic> {
  sqlite ??= await initSqlJs();
  return sqlite;
}

/** A hospital that has been open for a while */
export function open(seed = 1, milliseconds = 30_000): Hospital {
  const hospital = openHospital({ seed, sqlite });
  hospital.run(milliseconds);
  return hospital;
}

export function use(hospital: Hospital, tool: ToolCall['tool'], args: ToolCall['args'] = {}): ToolResult {
  let result: ToolResult | undefined;
  hospital.use({ tool, args }, (answer) => (result = answer));
  for (let waited = 0; !result && waited < 90_000; waited += 20) hospital.run(20);
  if (!result) throw new Error(`${tool} never answered`);
  return result;
}

/** Lets time pass until something is true. Returns the milliseconds that this took, or Infinity. */
export function runUntil(hospital: Hospital, atMost: number, isTrue: () => boolean): number {
  for (let passed = 0; passed <= atMost; passed += 500) {
    if (isTrue()) return passed;
    hospital.run(500);
  }
  return Infinity;
}

export function countWaiting(hospital: Hospital): number {
  const { people, outside } = hospital.snapshot();
  return outside + people.filter(({ state }) => state === 'waiting').length;
}

export const nameOf = (...breaks: Break[]): string => breaks.map(({ fault, variant = 0 }) => `${fault}-${variant}`).join(' and ');

/** Every form of every fault */
export const BREAKS: Required<Break>[] = FAULTS.flatMap(({ id, variants }) => Array.from({ length: variants }, (_, variant) => ({ fault: id, variant })));
