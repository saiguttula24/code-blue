import type { Break, ToolCall } from '../../../src/contract';

const call = (tool: ToolCall['tool'], args: ToolCall['args']): ToolCall => ({ tool, args });
const change = (service: string, setting: string, value: string) => call('change_setting', { service, setting, value });

/** What repairs every form of every fault. The names in here are the same in every hospital. */
const REPAIRS: Record<Break['fault'], ToolCall[][]> = {
  crash: [[call('restart', { service: 'pharmacy' })], [call('restart', { service: 'badges' })], [call('restart', { service: 'rooms' })]],
  'bad-release': [[call('roll_back', { service: 'front-desk' })], [call('roll_back', { service: 'pharmacy' })]],
  flood: [[call('block_sender', { sender: 'kiosk-3' })], [call('block_sender', { sender: 'scanner-2' })]],
  'missing-index': [[call('create_index', { table: 'patients', column: 'name' })], [call('create_index', { table: 'results', column: 'patient' })]],
  'full-disk': [
    [change('lab', 'log-level', 'normal'), call('delete_files', { kind: 'debug-logs' })],
    [change('badges', 'log-level', 'normal'), call('delete_files', { kind: 'debug-logs' })],
  ],
  'stuck-report': [[call('stop_session', { session: 'S-701' })], [call('stop_session', { session: 'S-702' })]],
  'old-password': [[change('messages', 'database-password', 'version 6')], [change('badges', 'database-password', 'version 8')]],
  'wrong-clock': [[call('set_clock', { service: 'badges' })], [call('set_clock', { service: 'pharmacy' })]],
  'poison-message': [[call('set_message_aside', { message: 'L-47913' })], [call('set_message_aside', { message: 'D-19988' })]],
  'expired-certificate': [
    [call('renew_certificate', { connection: 'lab-analyzer' })],
    [call('renew_certificate', { connection: 'front-desk-insurance' })],
  ],
  'wrong-units': [
    [call('roll_back', { service: 'lab' }), call('send_again', { what: 'results' })],
    [call('roll_back', { service: 'lab' }), call('send_again', { what: 'results' })],
  ],
  'wrong-address': [
    [change('pharmacy', 'address', '10.0.4.14'), call('send_again', { what: 'prescriptions' })],
    [change('messages', 'address', '10.0.4.21'), call('send_again', { what: 'results' })],
  ],
  'memory-leak': [
    [change('rooms', 'keep-charts', '15'), call('restart', { service: 'rooms' })],
    [change('records', 'keep-answers', '50'), call('restart', { service: 'records' })],
  ],
};

export const repairsOf = ({ fault, variant = 0 }: Break): ToolCall[] => REPAIRS[fault][variant] ?? [];
