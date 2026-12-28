import type { Place, ToolCall, ToolName } from '../../../../api/src/contract';
import type { Program } from '../hospital/messages';

/** Tools that always work at the same place */
const WORKPLACES: Partial<Record<ToolName, Place>> = {
  recent_changes: 'server-room',
  check_database: 'server-room',
  check_queue: 'server-room',
  create_index: 'server-room',
  stop_session: 'server-room',
  delete_files: 'server-room',
  set_message_aside: 'server-room',
};

/** Where in the building the engineer stands while it does this. Without an answer it stays where it is. */
export function placeOf({ tool, args }: ToolCall, programs: Program[]): Place | undefined {
  const { service, from, connection, sender, what } = args;
  if (what) return what === 'prescriptions' ? 'pharmacy' : 'lab';
  if (sender) return sender.startsWith('scanner') ? 'pharmacy' : 'check-in';
  // The connection 'lab-analyzer' belongs to the program 'lab'.
  const target = service ?? from ?? connection ?? '';
  return WORKPLACES[tool] ?? programs.find(({ name }) => target.startsWith(name))?.place;
}
