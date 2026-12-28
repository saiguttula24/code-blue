// Breaks between the programs: requests, clocks, certificates, addresses and messages

import type { ServiceName } from '../../contract';
import type { Breakdown, Variant } from './fault';

const flood = (sender: string, name: ServiceName, title: string): Variant => ({
  at: name,
  cause: `A button of ${sender} was stuck, so it sent hundreds of requests a second to ${title}, and nobody else got through.`,
  repair: `Block ${sender}.`,
  turn({ devices, programs, journal }) {
    devices.find((device) => device.name === sender)?.getStuck();
    if (programs[name].blocked.delete(sender)) journal.note('s.haas', `${name}: ${sender} is not blocked any more`);
  },
  isLeft: ({ devices, programs }) => devices.some((device) => device.name === sender && device.isStuck) && !programs[name].blocked.has(sender),
});

export const tooManyRequests: Breakdown = {
  id: 'flood',
  place: 'check-in',
  title: 'Let a kiosk send without a pause',
  about: 'A button is stuck, and one machine asks hundreds of times a second. Nobody else gets a word in.',
  level: 1,
  variants: [flood('kiosk-3', 'front-desk', 'the front desk'), flood('scanner-2', 'pharmacy', 'the pharmacy')],
};

const MINUTE = 60_000;

const wrongTime = (name: ServiceName, minutes: number, title: string): Variant => ({
  at: name,
  cause: `The clock of ${title} was ${Math.abs(minutes)} minutes ${minutes > 0 ? 'fast' : 'slow'}, so badges that were valid looked wrong.`,
  repair: `Set the clock of ${name} by the time server.`,
  turn({ programs, journal }) {
    programs[name].skew = minutes * MINUTE;
    journal.note('s.haas', `${name}: moved to a new machine`);
  },
  isLeft: ({ programs }) => Math.abs(programs[name].skew) > 1000,
});

export const wrongClock: Breakdown = {
  id: 'wrong-clock',
  place: 'server-room',
  title: 'Set a clock wrong',
  about: 'Badges are valid for one minute. When a clock is wrong, they are not valid yet, or not any more.',
  level: 3,
  variants: [wrongTime('badges', 12, 'the program that writes the badges'), wrongTime('pharmacy', 25, 'the pharmacy')],
};

const expired = (connection: string, name: ServiceName, title: string): Variant => ({
  at: name,
  cause: `The certificate of the connection to ${title} had expired, so the program did not talk to it any more.`,
  repair: `Renew the certificate of ${connection}.`,
  turn: ({ network, clock }) => void network.certificates.set(connection, { until: clock.now }),
  isLeft: ({ network, clock }) => (network.certificates.get(connection)?.until ?? 0) <= clock.now,
});

export const expiredCertificate: Breakdown = {
  id: 'expired-certificate',
  place: 'lab',
  title: 'Let a certificate expire',
  about: 'Machines show each other a kind of passport before they talk. This one is out of date, so the door stays closed.',
  level: 1,
  variants: [expired('lab-analyzer', 'lab', 'the analyzer'), expired('front-desk-insurance', 'front-desk', 'the insurance')],
};

const lost = (name: ServiceName, address: string, title: string, what: string): Variant => ({
  at: name,
  cause: `The address book led to a test system instead of ${title}. It answered "fine", and the ${what} were lost.`,
  repair: `Correct the address of ${title}, then send the ${what} again.`,
  turn({ network, journal }) {
    network.addresses.set(name, address);
    journal.note('address import', 'address book: 14 entries read, 1 changed');
  },
  isLeft: ({ programs }) => programs[name].setting('address') !== programs[name].address,
});

export const wrongAddress: Breakdown = {
  id: 'wrong-address',
  place: 'pharmacy',
  title: 'Mix up an address',
  about: 'Work goes to a test system by mistake. It answers "fine" and does nothing, so nobody sees an error anywhere.',
  level: 3,
  variants: [
    lost('pharmacy', '10.0.9.14', 'the pharmacy', 'prescriptions'),
    lost('messages', '10.0.9.21', 'the message queue', 'results'),
  ],
};

const unreadable = (id: string, from: string, body: string): Variant => ({
  at: 'messages',
  cause: `The message ${id} from ${from} was damaged. The reader of the queue crashed at it again and again, and everything behind it waited.`,
  repair: `Set the message ${id} aside, so that a person can look at it.`,
  turn: ({ queue, clock }) => void queue.waiting.push({ id, from, body, arrived: clock.now, tries: 0, problem: '' }),
  isLeft: ({ queue }) => queue.waiting.some((message) => message.id === id),
});

export const poisonMessage: Breakdown = {
  id: 'poison-message',
  place: 'lab',
  title: 'Send a message that nobody can read',
  about: 'The reader of the messages crashes at it, starts again, and takes the same one. Everything behind it waits.',
  level: 2,
  variants: [
    unreadable('L-47913', 'lab', 'PID|45304|Kamal García\nORD|47913\nOBX|glucose|5.1\nOBX|crea'),
    unreadable('D-19988', 'monitor-4', 'DEV|monitor-4\nOBX|battery|\nEND'),
  ],
};
