import type { SqlJsStatic } from 'sql.js';
import type { ServiceName } from '../contract';
import { createClock, type Clock } from './kernel/clock';
import { createRandom, type Random } from './kernel/random';
import { createDevices, type Device } from './network/devices';
import { createDisk, type Disk } from './network/disk';
import { createJournal, type Journal } from './network/journal';
import { createNetwork, type Network } from './network/network';
import { createProgram, type Program } from './network/program';
import { createPeople, type People } from './people/people';
import { badges } from './programs/badges';
import { frontDesk } from './programs/front-desk';
import { lab } from './programs/lab';
import { createMessages, type Queue } from './programs/messages';
import { analyzer, insurance, testMessages, testPharmacy } from './programs/others';
import { pharmacy } from './programs/pharmacy';
import { rooms } from './programs/rooms';
import { createRecords, type Records } from './records/records';
import { createWatch, type Watch } from './watch/watch';

/** Everything that is in the hospital. Tools, breaks and the check work with it from outside. */
export interface House {
  clock: Clock;
  random: Random;
  network: Network;
  disk: Disk;
  journal: Journal;
  records: Records;
  queue: Queue;
  programs: Record<ServiceName, Program>;
  devices: Device[];
  people: People;
  watch: Watch;
}

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/** What happened before the hospital opened */
const BEFORE = [
  { at: -26 * HOUR, who: 'd.ortiz', what: 'front-desk: release 2.3 "Larger letters on wristbands"' },
  { at: -21 * HOUR, who: 'm.weber', what: 'rooms: release 4.1 "Earlier results as a curve"' },
  { at: -5 * HOUR, who: 'yearly rotation', what: 'records: new password for user lab, version 3' },
  { at: -5 * HOUR, who: 'yearly rotation', what: 'lab: database-password from version 2 to version 3' },
  { at: -2 * HOUR, who: 'night job', what: 'disk: backup finished and copied to the other building, 9.2 GB' },
  { at: -7 * MINUTE, who: 's.haas', what: 'messages: restarted after an update of its machine' },
];

export function buildHouse(seed: number, sqlite: SqlJsStatic): House {
  const clock = createClock();
  const random = createRandom(seed);
  const network = createNetwork(random);
  // The audit log says who has opened which chart, and has to be kept for years
  const disk = createDisk(40, { database: 22.1, 'old-backups': 9.2, 'audit-log': 4.4, 'debug-logs': 0.3, 'waiting-messages': 0.1 });
  const journal = createJournal(clock, BEFORE);
  const records = createRecords(sqlite, clock, disk);
  const messages = createMessages(clock);
  const surroundings = { clock, network, disk, journal };

  network.certificates.set('lab-analyzer', { until: 47 * DAY });
  network.certificates.set('front-desk-insurance', { until: 9 * DAY });
  const programs = {
    'front-desk': createProgram(frontDesk, surroundings, -26 * HOUR),
    rooms: createProgram(rooms, surroundings, -21 * HOUR),
    lab: createProgram(lab, surroundings, -5 * HOUR),
    pharmacy: createProgram(pharmacy, surroundings, -9 * DAY),
    records: createProgram(records.blueprint, surroundings, -9 * DAY),
    messages: createProgram(messages.blueprint, surroundings, -7 * MINUTE),
    badges: createProgram(badges, surroundings, -9 * DAY),
  };
  for (const { name, setting } of Object.values(programs)) records.passwords.set(name, setting('database-password'));
  createProgram(analyzer, surroundings);
  createProgram(insurance, surroundings);
  createProgram(testPharmacy, surroundings);
  createProgram(testMessages, surroundings);
  const devices = createDevices(clock, random, network);
  const people = createPeople(clock, random, network, records.store);
  const watch = createWatch(clock, people, programs);
  return { clock, random, network, disk, journal, records, queue: messages.queue, programs, devices, people, watch };
}
