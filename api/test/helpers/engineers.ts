import type { CaseFile, Decide, Decision, Question, RunEvent, ToolCall } from '../../src/contract';
import { repair, type RepairOptions } from '../../src/agent/repair';
import { openTinyHospital } from './tiny-hospital';

export const call = (tool: ToolCall['tool'], args: ToolCall['args'] = {}): ToolCall => ({ tool, args });
export const decision = (wanted: ToolCall, more: Partial<Decision> = {}): Decision => ({ learned: 'Something.', suspect: 'The new release', sure: 60, why: 'It may help.', call: wanted, ...more });

export const FINISH = call('finish', { cause: 'Release 2.4 of the front desk could not check in people without a middle name.', prevention: 'Try a new release with a few people first.' });
export const ROLL_BACK = call('roll_back', { service: 'front-desk' });

/** Decides what stands in the script, one after the other. An error stands for an AI that cannot be reached. */
export function follow(...script: (ToolCall | Error)[]): { decide: Decide; files: CaseFile[] } {
  const files: CaseFile[] = [];
  const decide: Decide = async (file) => {
    const next = script[files.length];
    files.push(file);
    if (!next) throw new Error('The engineer was asked more often than expected');
    if (next instanceof Error) throw next;
    return { decision: decision(next), model: 'pretend', units: 10, thinking: 1500 };
  };
  return { decide, files };
}

/** Lets an engineer with this script repair the tiny hospital. The person says yes, unless a test wants something else. */
export async function play(script: (ToolCall | Error)[], options: Partial<RepairOptions> = {}) {
  const { calls, options: hospital } = openTinyHospital(), { decide, files } = follow(...script);
  const events: RunEvent[] = [], questions: Question[] = [];
  const ask: RepairOptions['ask'] = async (question) => (questions.push(question), { approved: true });
  const { report, steps } = await repair({ ...hospital, decide, ask, onEvent: (event) => events.push(event), signal: new AbortController().signal, ...options });
  return { report, steps, events, questions, calls, files };
}
