import type { ToolCall, ToolName } from '../contract';
import { isProgram, PROGRAMS } from './tools';

// Every call in plain words for people. Written by code, so that nothing sounds more harmless than it is.

interface Words {
  /** 'Go back', 'Goes back', 'Went back' */
  verb: [order: string, now: string, past: string];
  what: (args: ToolCall['args']) => string;
}

const nameOf = (program = '') => (isProgram(program) ? PROGRAMS[program] : `the ${program}`);

const WORDS: Record<ToolName, Words> = {
  look_around: { verb: ['Look', 'Looks', 'Looked'], what: () => 'at the whole hospital' },
  read_log: { verb: ['Read', 'Reads', 'Read'], what: ({ service }) => `the log of ${nameOf(service)}` },
  check_service: { verb: ['Check', 'Checks', 'Checked'], what: ({ service }) => `${nameOf(service)}: settings, load, clock` },
  recent_changes: { verb: ['Look', 'Looks', 'Looked'], what: () => 'at what was changed lately' },
  check_database: { verb: ['Look', 'Looks', 'Looked'], what: () => 'into the database' },
  check_queue: { verb: ['Look', 'Looks', 'Looked'], what: () => 'at the messages that wait in the queue' },
  test_connection: { verb: ['Try', 'Tries', 'Tried'], what: ({ from, to }) => `a call from ${nameOf(from)} to ${nameOf(to)}` },
  restart: { verb: ['Restart', 'Restarts', 'Restarted'], what: ({ service }) => nameOf(service) },
  roll_back: { verb: ['Go back', 'Goes back', 'Went back'], what: ({ service }) => `to the previous release of ${nameOf(service)}` },
  change_setting: { verb: ['Set', 'Sets', 'Set'], what: ({ service, setting, value }) => `${setting} of ${nameOf(service)} to "${value}"` },
  create_index: { verb: ['Create', 'Creates', 'Created'], what: ({ table, column }) => `an index on ${column} in the table ${table}` },
  stop_session: { verb: ['End', 'Ends', 'Ended'], what: ({ session }) => `the database session ${session}` },
  delete_files: { verb: ['Delete', 'Deletes', 'Deleted'], what: ({ kind = '' }) => `the ${kind.replaceAll('-', ' ')}` },
  set_message_aside: { verb: ['Put', 'Puts', 'Put'], what: ({ message }) => `the message ${message} aside for a person` },
  set_clock: { verb: ['Set', 'Sets', 'Set'], what: ({ service }) => `the clock of ${nameOf(service)} to the right time` },
  block_sender: { verb: ['Block', 'Blocks', 'Blocked'], what: ({ sender }) => `all requests from ${sender}` },
  renew_certificate: { verb: ['Get', 'Gets', 'Got'], what: ({ connection }) => `a new certificate for ${connection}` },
  send_again: { verb: ['Send', 'Sends', 'Sent'], what: ({ what }) => `the missing ${what} once more` },
  finish: { verb: ['Have', 'Has', 'Had'], what: () => 'the whole hospital checked' },
  call_a_person: { verb: ['Call', 'Calls', 'Called'], what: () => 'a person for help' },
};

function say({ tool, args }: ToolCall, form: 0 | 1 | 2): string {
  const { verb, what } = WORDS[tool];
  return `${verb[form]} ${what(args)}`;
}

/** 'Reads the log of the front desk', 'Goes back to the previous release of the lab' */
export const sayCall = (call: ToolCall): string => say(call, 1);
/** 'Went back to the previous release of the lab' */
export const sayDone = (call: ToolCall): string => say(call, 2);
/** 'Go back to the previous release of the lab?' */
export const askFor = (call: ToolCall): string => `${say(call, 0)}?`;
