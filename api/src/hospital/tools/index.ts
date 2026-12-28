import type { FinalTool, ToolCall, ToolName, ToolResult } from '../../contract';
import type { House } from '../house';
import { start, type Task } from '../kernel/task';
import { messageOf } from '../network/words';
import { namesIn } from '../records/town';
import { checkDatabase, checkQueue, testConnection } from './look-at-data';
import { checkService, lookAround, readLog, recentChanges } from './look-at-programs';
import {
  blockSender, changeSetting, createIndex, deleteFiles, renewCertificate, restart, rollBack, sendAgain, setClock, setMessageAside, stopSession,
} from './repair';
import { LONGEST, type Tool } from './tool';

const TOOLS: Record<Exclude<ToolName, FinalTool>, Tool> = {
  look_around: lookAround,
  read_log: readLog,
  check_service: checkService,
  recent_changes: recentChanges,
  check_database: checkDatabase,
  check_queue: checkQueue,
  test_connection: testConnection,
  restart,
  roll_back: rollBack,
  change_setting: changeSetting,
  create_index: createIndex,
  stop_session: stopSession,
  delete_files: deleteFiles,
  set_message_aside: setMessageAside,
  set_clock: setClock,
  block_sender: blockSender,
  renew_certificate: renewCertificate,
  send_again: sendAgain,
};

export function useTool(house: House, { tool, args }: ToolCall, done: (result: ToolResult) => void): void {
  start(house.clock, carryOut(), (outcome) => {
    const text = 'value' in outcome ? outcome.value : messageOf(outcome.error).slice(0, LONGEST);
    // The numbers of patients stay readable, because without them nobody could follow a case. In a real hospital they are personal data, too.
    done({ ok: 'value' in outcome, text, private: namesIn(text) });
  });

  function* carryOut(): Task<string> {
    const work = Object.hasOwn(TOOLS, tool) ? TOOLS[tool as keyof typeof TOOLS] : undefined;
    if (!work) throw new Error(`${tool} is nothing that the hospital can do.`);
    return yield* work(house, args);
  }
}
