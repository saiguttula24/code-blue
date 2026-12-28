import type { ServiceName, ToolCall, ToolName } from '../contract';

// What the engineer can do. The AI reads this table, and the code checks every call against it.

export interface Tool {
  kind: 'look' | 'repair' | 'end';
  /** All of them are needed. */
  args: readonly string[];
  /** What a look shows. For the repairs, the runbook says when to use them. */
  about?: string;
}

export const TOOLS: Record<ToolName, Tool> = {
  look_around: { kind: 'look', args: [], about: 'alarms, and one line for every program' },
  recent_changes: { kind: 'look', args: [], about: 'releases, settings and so on, the newest one first' },
  read_log: { kind: 'look', args: ['service'], about: 'the last half minute, errors first, equal lines counted' },
  check_service: { kind: 'look', args: ['service'], about: 'release, clock, memory, who sends requests, settings' },
  check_database: { kind: 'look', args: [], about: 'slow searches, locks, indexes, disk' },
  check_queue: { kind: 'look', args: [], about: 'messages that wait or are held back' },
  test_connection: { kind: 'look', args: ['from', 'to'], about: 'who really answers' },
  restart: { kind: 'repair', args: ['service'] },
  roll_back: { kind: 'repair', args: ['service'] },
  change_setting: { kind: 'repair', args: ['service', 'setting', 'value'] },
  create_index: { kind: 'repair', args: ['table', 'column'] },
  stop_session: { kind: 'repair', args: ['session'] },
  delete_files: { kind: 'repair', args: ['kind'] },
  set_message_aside: { kind: 'repair', args: ['message'] },
  set_clock: { kind: 'repair', args: ['service'] },
  block_sender: { kind: 'repair', args: ['sender'] },
  renew_certificate: { kind: 'repair', args: ['connection'] },
  send_again: { kind: 'repair', args: ['what'] },
  finish: { kind: 'end', args: ['cause', 'prevention'] },
  call_a_person: { kind: 'end', args: ['reason'] },
};

/** What every engineer on call does first. Nobody has to think about it, so the code does it. */
export const ROUTINE: readonly ToolCall[] = [{ tool: 'look_around', args: {} }, { tool: 'recent_changes', args: {} }];
/** With the routine */
export const MOST_STEPS = 14;

/** The programs in words for people */
export const PROGRAMS: Record<ServiceName, string> = {
  'front-desk': 'the front desk',
  rooms: "the doctors' rooms",
  lab: 'the lab',
  pharmacy: 'the pharmacy',
  records: 'the database',
  messages: 'the message queue',
  badges: 'the badge service',
};

export const isTool = (name: string): name is ToolName => Object.hasOwn(TOOLS, name);
export const isProgram = (name: string): name is ServiceName => Object.hasOwn(PROGRAMS, name);
export const isRepair = ({ tool }: ToolCall) => TOOLS[tool].kind === 'repair';
/** 'read_log lab': the way in which the AI reads what was done */
export const writeCall = ({ tool, args }: ToolCall): string => [tool, ...Object.values(args)].join(' ');
