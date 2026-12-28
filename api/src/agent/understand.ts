import { SETTINGS } from './question';
import { toLine } from './text';
import { isTool, TOOLS, type Tool } from './tools';

// Small models often know what they want and only write it down in another form. What is clearly meant gets the right form here, before it is checked.
// Whatever can mean two things stays as it is, and then the AI is asked again.

type Args = Record<string, unknown>;

/** What the arguments of the tools are called. Any other name can only stand for the one that is missing. */
const KNOWN = new Set(Object.values(TOOLS).flatMap(({ args }) => args));
/** Some models put the arguments next to the tool and leave args empty. */
export const pickArgs = (written: Args): Args => Object.fromEntries(Object.entries(written).filter(([key]) => KNOWN.has(key)));

const CALL = new RegExp(`^(${Object.keys(TOOLS).join('|').replaceAll('_', '[\\s_-]+')})\\b[\\s(:]*(.*?)\\)?$`, 'i');
/** service="lab" */
const unwrap = (text: string) => text.trim().replace(/^\w+\s*[=:]\s*/, '').replace(/^["']|["']$/g, '');

/** 'change_setting lab log-level normal' and 'change_setting(lab, log-level, normal)'. The case file shows calls like this, so the AI copies it. */
function splitCall(written: string): { tool: string; behind: string } {
  const [, tool = written, behind = ''] = CALL.exec(written) ?? [];
  return { tool: tool.toLowerCase().replace(/[\s-]+/g, '_'), behind };
}

/** One value for every argument, in their order. The last one may consist of several words, such as 'version 6'. */
function readBehind(behind: string, needed: readonly string[]): Args {
  const words = behind.split(behind.includes(',') ? ',' : ' ').map(unwrap), last = needed.length - 1;
  if (words.length < needed.length) return {};
  return Object.fromEntries(needed.map((key, index) => [key, index < last ? words[index] : words.slice(last).join(' ')]));
}

/** { program: 'lab' } instead of { service: 'lab' }, and { 'log-level': 'normal' } instead of { setting: 'log-level', value: 'normal' } */
function findOtherNames(args: Args, missing: string[]): Args {
  const [other, ...more] = Object.keys(args).filter((key) => !KNOWN.has(key) && toLine(args[key]));
  if (!other || more.length > 0) return {};
  const setting = other.replaceAll('_', '-');
  if (missing.join() === 'setting,value' && Object.hasOwn(SETTINGS, setting)) return { setting, value: args[other] };
  return missing.length === 1 ? { [missing[0]!]: args[other] } : {};
}

/** What a message, a session and a device are called. Nothing else in the text matters: 'D-19988 from monitor-4'. */
const NAMES: Record<string, RegExp> = { message: /\b[A-Z]-\d+\b/g, session: /\b[A-Z]-\d+\b/g, sender: /\b[a-z]+-\d+\b/g };

function findName(key: string, written: unknown): unknown {
  const pattern = NAMES[key], names = new Set(pattern && toLine(written).match(pattern));
  return names.size === 1 ? [...names][0] : written;
}

/** Passwords have versions, and '8' can only be 'version 8'. */
const toVersion = (written: unknown) => toLine(written).replace(/^(?:v|version)?[\s_-]*(\d+)$/i, 'version $1');

/** The arguments that a tool needs, wherever the AI has put them */
function collectArgs(sent: Args, behind: string, { kind, args: needed }: Tool): Args {
  const listMissing = (given: Args) => needed.filter((key) => !toLine(given[key]));
  // The sentences at the end of a run are full of commas and spaces.
  const isBehind = kind !== 'end' && listMissing(sent).length === needed.length;
  const given = isBehind ? { ...sent, ...readBehind(behind, needed) } : sent;
  return { ...given, ...findOtherNames(given, listMissing(given)) };
}

export function understand(tool: unknown, sent: Args): { tool: unknown; args: Args } {
  const call = splitCall(toLine(tool));
  if (!isTool(call.tool)) return { tool, args: sent };
  const collected = Object.entries(collectArgs(sent, call.behind, TOOLS[call.tool])), args = Object.fromEntries(collected.map(([key, written]) => [key, findName(key, written)]));
  return { tool: call.tool, args: args.setting === 'database-password' ? { ...args, value: toVersion(args.value) } : args };
}
