import type { ToolCall } from '../contract';
import { isObject, toLine, toSentence } from './text';
import { isTool, PROGRAMS, TOOLS } from './tools';

// A call of a tool, whoever has written it, as the hospital gets it: a tool that exists, with exactly the arguments that it knows.

export type Read<T> = { value: T } | { problem: string };

/** No name in the hospital is longer. A longer one could tell a story to the person who has to say yes. */
const LONGEST_NAME = 40;
/** The cause can be two things that were broken at the same time. */
const LONGEST_CLAIM = 240;
/** Arguments that people read */
const SENTENCES = ['cause', 'prevention', 'reason'];
/** Arguments that name a program of the hospital. A connection can also lead to a device. */
const PROGRAM_NAMES = ['service', 'from'];
/** Arguments whose names are written in small letters and with hyphens. Others, such as the number of a message, stay as they are. */
const PLAIN_NAMES = ['setting', 'kind', 'what', 'connection', 'sender'];

/** 'Debug Logs' and 'debug_logs' both mean 'debug-logs'. */
const toPlainName = (text: string) => text.toLowerCase().replace(/^the /, '').replace(/[\s_]+/g, '-');

/** 'Front Desk', 'the front desk' and 'front_desk' all mean 'front-desk', and 'database' means 'records'. */
function findProgram(text: string): string | undefined {
  const wanted = toPlainName(text);
  return Object.entries(PROGRAMS).find(([name, words]) => wanted === name || wanted === toPlainName(words))?.[0];
}

function readArgument(key: string, written: unknown): Read<string> {
  if (SENTENCES.includes(key)) return { value: toSentence(written, LONGEST_CLAIM) };
  const text = toLine(written);
  if (text.length > LONGEST_NAME) return { problem: `${key} is too long.` };
  if (PLAIN_NAMES.includes(key)) return { value: toPlainName(text) };
  if (!PROGRAM_NAMES.includes(key) && key !== 'to') return { value: text };
  const program = findProgram(text);
  if (text && !program && key !== 'to') return { problem: `There is no program called "${text}". There is ${Object.keys(PROGRAMS).join(', ')}.` };
  return { value: program ?? text };
}

/** A small model sometimes writes where the version of a password stands, and not the version. No person should have to say yes to that. */
function findWrongVersion({ service, setting, value = '' }: ToolCall['args']): string | undefined {
  if (setting !== 'database-password' || /^version \d+$/.test(value)) return undefined;
  return `"${value}" is not a version. The number stands in recent_changes, behind "new password for user ${service}".`;
}

export function readCall(tool: unknown, written: unknown): Read<ToolCall> {
  const name = toLine(tool).toLowerCase().replace(/[\s-]+/g, '_');
  if (!isTool(name)) return { problem: `There is no tool called "${name.slice(0, LONGEST_NAME)}". Choose one from the list.` };
  const { args: needed } = TOOLS[name], sent = isObject(written) ? written : {}, args: ToolCall['args'] = {};
  for (const key of needed) {
    const argument = readArgument(key, sent[key]);
    if ('problem' in argument) return argument;
    if (!argument.value) return { problem: `${name} needs ${needed.join(', ')}. You gave no ${key}.` };
    args[key] = argument.value;
  }
  const problem = findWrongVersion(args);
  return problem ? { problem } : { value: { tool: name, args } };
}
