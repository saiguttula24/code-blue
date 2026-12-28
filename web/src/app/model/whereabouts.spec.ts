import type { ToolCall } from '../../../../api/src/contract';
import type { Program } from '../hospital/messages';
import { placeOf } from './whereabouts';

const programs = [
  { name: 'front-desk', place: 'check-in' },
  { name: 'lab', place: 'lab' },
  { name: 'records', place: 'server-room' },
] as Program[];
const place = (tool: ToolCall['tool'], args: ToolCall['args'] = {}) =>
  placeOf({ tool, args }, programs);

describe('where the engineer stands', () => {
  it('is where the program runs that it works on', () => {
    expect(place('read_log', { service: 'lab' })).toBe('lab');
    expect(place('test_connection', { from: 'front-desk', to: 'records' })).toBe('check-in');
    expect(place('renew_certificate', { connection: 'lab-analyzer' })).toBe('lab');
  });

  it('is the server room for everything about the database and the queue', () => {
    expect(place('create_index', { table: 'patients', column: 'name' })).toBe('server-room');
    expect(place('set_message_aside', { message: 'L-1' })).toBe('server-room');
  });

  it('is unknown for the last words, so it stays where it was', () => {
    expect(place('finish', { cause: 'The lab was off.', prevention: '' })).toBeUndefined();
  });
});
