import type { AskModel, ChatMessage } from '../../src/agent/model';
import type { Step, ToolCall } from '../../src/contract';
import { decision } from './engineers';

/** What a good model sends: all fields of next_step as JSON */
export const written = ({ tool, args }: ToolCall, more: object = {}): string => JSON.stringify({ learned: 'The front desk fails.', suspect: 'The new release', sure: 70, why: 'It came just before.', tool, args, ...more });

/** Answers with these texts, one after the other. An error stands for a failure. */
export function say(...answers: (string | Error)[]): { askModel: AskModel; seen: ChatMessage[][] } {
  const seen: ChatMessage[][] = [];
  const askModel: AskModel = async (messages) => {
    const next = answers[seen.length];
    seen.push(messages);
    if (next instanceof Error) throw next;
    if (next === undefined) throw new Error('The model was asked more often than expected');
    return { text: next, model: 'pretend', inputTokens: 1200, outputTokens: 120, units: 11 };
  };
  return { askModel, seen };
}

/** Steps that were done already. Each one is free and went well, unless a test wants something else. */
export const stepsOf = (...done: (Partial<Step> & { call: ToolCall })[]): Step[] => done.map((step, index) => ({
  ...decision(step.call), number: index + 1, at: (index + 1) * 2000, gate: 'free', ok: true, result: `${step.call.tool} done`, learned: index > 0 ? `Learned from step ${index}.` : '', ...step,
}));
