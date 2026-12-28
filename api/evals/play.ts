import type { SqlJsStatic } from 'sql.js';
import { repair } from '../src/agent/repair';
import type { Decide, Hospital, Recording, ToolCall, ToolResult } from '../src/contract';
import { openHospital } from '../src/hospital';
import type { Case } from './cases';

// Plays a breakdown with the real hospital and the real loop. The hospital has a clock of its own, which goes on
// whenever somebody needs time: the AI for thinking, a tool for its work, a person for an answer.

const USUAL_WORK = 30 * 1000;
const LONGEST_SILENCE = 120 * 1000;
const PERSON_THINKS = 3000;
const LONGEST_TOOL = 120 * 1000;
const TICK = 50;

/** A hospital with the breakdown, at the moment of the first alarm */
export function openBroken({ breaks, seed }: Case, sqlite: SqlJsStatic): Hospital {
  const hospital = openHospital({ seed, sqlite });
  hospital.run(USUAL_WORK);
  hospital.break(...breaks);
  for (let waited = 0; hospital.snapshot().alarms.length === 0 && waited < LONGEST_SILENCE; waited += TICK) hospital.run(TICK);
  return hospital;
}

/** Lets the hospital run until the tool has done its work */
export function carryOut(hospital: Hospital, call: ToolCall): ToolResult {
  let result: ToolResult | undefined;
  hospital.use(call, (answer) => (result = answer));
  for (let waited = 0; !result && waited < LONGEST_TOOL; waited += TICK) hospital.run(TICK);
  return result ?? { ok: false, text: `${call.tool} did not come to an end.`, private: [] };
}

/** `ask` stands for the person who decides about risky steps. */
export async function sendEngineer(hospital: Hospital, decide: Decide, ask = async () => ({ approved: true })) {
  return repair({
    hospital: { use: async (call) => carryOut(hospital, call), check: async () => hospital.check(), snapshot: async () => hospital.snapshot() },
    async decide(file, signal) {
      const decided = await decide(file, signal);
      hospital.run(decided.thinking);
      return decided;
    },
    ask() {
      hospital.run(PERSON_THINKS);
      return ask();
    },
    wait: async (milliseconds) => hospital.run(milliseconds),
    now: () => hospital.snapshot().now, onEvent: () => {}, signal: new AbortController().signal,
  });
}

/** The person says yes to everything. */
export async function playCase(wanted: Case, decide: Decide, sqlite: SqlJsStatic): Promise<Recording> {
  const hospital = openBroken(wanted, sqlite), alarms = hospital.snapshot().alarms.map(({ text }) => text);
  const { report, steps } = await sendEngineer(hospital, decide);
  return { ...wanted, date: new Date().toISOString().slice(0, 10), alarms, steps, report };
}
