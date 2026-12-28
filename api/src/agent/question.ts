import type { Question, ToolCall } from '../contract';
import { askFor } from './words';

// What a person reads before a risky step. The code writes it from the call, so the AI cannot make it sound harmless.

interface Consequence {
  effect: string;
  undo: string;
}

const CONSEQUENCES = {
  restart: {
    effect: 'The program stops for about a second. Whoever works with it at this moment is cut off and has to begin again.',
    undo: 'This cannot be undone.',
  },
  roll_back: {
    effect: 'The older release takes over at once, for everybody. Whatever was new or corrected in the current one is gone.',
    undo: 'The newer release can be installed again.',
  },
  create_index: {
    effect: 'Searches for this column get fast. The index needs some room on the disk, and saving takes a little longer from now on.',
    undo: 'The index can be deleted again.',
  },
  stop_session: {
    effect: 'Whatever this session was working on is thrown away. Whoever started it has to begin again.',
    undo: 'This cannot be undone.',
  },
  delete_files: {
    effect: 'The files are gone for good. Nobody can look up in them any more what happened.',
    undo: 'This cannot be undone.',
  },
  block_sender: {
    effect: 'Nothing that this device sends gets through any more. Nobody can use it until a person lets it in again.',
    undo: 'The engineer cannot undo this. A person can.',
  },
} satisfies Record<string, Consequence>;

/** What a setting does. The gate lets nobody change one that is not here, because a person can only decide about something that is explained. */
export const SETTINGS: Record<string, string> = {
  'log-level': 'With "normal" the program writes down what matters. With "debug" it writes down everything, until the disk is full.',
  'keep-charts': 'So many charts stay in the memory. With "all" it fills up, and the program crashes again and again.',
  'keep-answers': 'So many answers stay in the memory. With "all" it fills up, and the database crashes again and again.',
  'requests-at-once': 'The program works on so many requests at the same time. With too few, people wait. With too many, everything gets slow.',
  'connections': 'So many requests can use the database at the same time. With too few, people wait. With too many, everything gets slow.',
  'database-password': 'The program uses this version of its password for the database. With a wrong one it is locked out.',
  'address': 'From now on everybody looks for the program at this address. If something else answers there, work gets lost without an error.',
  'label-language': 'The pharmacy prints its labels in this language. Some patients may not be able to read them.',
};

export type RiskyTool = keyof typeof CONSEQUENCES | 'change_setting';

function explain({ tool, args }: ToolCall & { tool: RiskyTool }): Consequence {
  return tool === 'change_setting' ? { effect: SETTINGS[args.setting ?? ''] ?? '', undo: 'The old value can be set again.' } : CONSEQUENCES[tool];
}

export const createQuestion = (id: string, call: ToolCall & { tool: RiskyTool }, why: string): Question => ({ id, call, title: askFor(call), ...explain(call), why });
