import { createGuard, isNotDone, type LogEntry, type Verdict } from 'two-keys';
import type { Decision, Question, Step, ToolCall, ToolName, ToolResult } from '../contract';
import { createQuestion, SETTINGS, type RiskyTool } from './question';
import { readCall } from './read-call';
import { MOST_STEPS } from './tools';

// Everything between the AI and the hospital goes through here: calls on the way in, results on the way out.

type Args = ToolCall['args'];

const never = (reason: string): Verdict => ({ decision: 'refuse', reason });

/** 'allow' harms nobody. 'ask' needs a person. What is refused stays forbidden, whatever a person says. */
export const RULES: Record<ToolName, 'allow' | 'ask' | ((args: Args) => Verdict)> = {
  look_around: 'allow',
  read_log: 'allow',
  check_service: 'allow',
  recent_changes: 'allow',
  check_database: 'allow',
  check_queue: 'allow',
  test_connection: 'allow',
  set_message_aside: 'allow',
  set_clock: 'allow',
  renew_certificate: 'allow',
  send_again: 'allow',
  finish: 'allow',
  call_a_person: 'allow',
  // Everybody works with the database.
  restart: ({ service }) => (service === 'records' ? 'ask' : 'allow'),
  // It can also be a monitor at a bed, and no tool lets it in again.
  block_sender: 'ask',
  roll_back: 'ask',
  create_index: 'ask',
  stop_session: 'ask',
  // Certificates, badges, impossible values, logins: whatever is not in the list protects patients, or nobody has thought about it yet.
  change_setting: ({ setting = '' }) => (Object.hasOwn(SETTINGS, setting) ? 'ask' : never(`Only ${Object.keys(SETTINGS).join(', ')} may be changed`)),
  delete_files: ({ kind }) => (kind === 'debug-logs' ? 'ask' : never('Only debug-logs may be deleted')),
};

/** The hints and the objections notice much earlier when the engineer walks in circles. This holds even without them. */
const LIMITS = { calls: MOST_STEPS, repeats: 5 };
/** Milliseconds. Whoever looks into another tab for a moment should still be able to answer. The pass for a run is good for longer. */
const PATIENCE = 15 * 60 * 1000;

const A_PERSON = 'A person said no', NOBODY = 'Nobody answered', NOT_DONE = 'so it was not done. If nothing else can help, call a person.';

interface GateOptions {
  carryOut: (call: ToolCall) => Promise<ToolResult>;
  ask: (question: Question, signal: AbortSignal) => Promise<{ approved: boolean }>;
}

/** How the gate has decided, and exactly what the AI gets to read */
export type Passed = Pick<Step, 'gate' | 'ok' | 'result'>;
export type Gate = (decision: Pick<Decision, 'call' | 'why'>) => Promise<Passed>;

/** One gate for one run: names, limits and the log never mix. */
export function createGate({ carryOut, ask }: GateOptions): Gate {
  const log: LogEntry[] = [];
  let reason = '';
  const guard = createGuard<Record<ToolName, (args: Args) => ToolResult>>({
    rules: RULES,
    otherwise: 'refuse',
    limits: LIMITS,
    patience: PATIENCE,
    ask: async ({ id, tool, args }, signal) => {
      const { approved } = await ask(createQuestion(id, { tool: tool as RiskyTool, args: args as Args }, reason), signal);
      return { approved, by: 'visitor' };
    },
    log: (entry) => void log.push(entry),
  });
  const run = guard.start();

  return async ({ call, why }) => {
    // What the tool does not know would come along without a word in the question.
    const read = readCall(call.tool, call.args);
    if ('problem' in read) return { gate: 'refused', ok: false, result: `Not allowed: ${read.problem}` };
    const { tool, args } = read.value, begin = log.length;
    reason = why;
    const answer = await run.call(tool, args, async (real) => {
      const { ok, text, private: names } = await carryOut({ tool, args: real });
      for (const name of names) run.keep('name', name);
      return { ok, text };
    });

    // The log of the guard knows how it has decided.
    const entries = log.slice(begin), last = entries.at(-1);
    const gate = entries.some(({ event }) => event === 'approved') ? 'approved' : 'free';
    if (!isNotDone(answer)) return { gate, ok: answer.ok, result: answer.text };
    if (last?.event === 'failed') return { gate, ok: false, result: answer.message };
    if (last?.event === 'denied') return { gate: 'declined', ok: false, result: `${last.by === 'nobody' ? NOBODY : A_PERSON}, ${NOT_DONE}` };
    return { gate: 'refused', ok: false, result: `Not allowed: ${last?.reason ?? 'this call could not be checked'}.` };
  };
}
