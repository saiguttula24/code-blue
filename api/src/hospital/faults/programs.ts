// Breaks inside of a program: its process, its release and its settings

import type { ServiceName } from '../../contract';
import type { Breakdown, Variant } from './fault';

const off = (name: ServiceName, title: string): Variant => ({
  at: name,
  cause: `The program ${title} was switched off, and nobody started it again.`,
  repair: 'Start it again.',
  turn: ({ programs }) => programs[name].switchOff('maintenance script'),
  isLeft: ({ programs }) => programs[name].process.state === 'stopped',
});

export const crash: Breakdown = {
  id: 'crash',
  place: 'pharmacy',
  title: 'Switch a program off',
  about: 'A program is stopped, and nobody starts it again. Everything that needs it stands still.',
  level: 1,
  variants: [off('pharmacy', 'of the pharmacy'), off('badges', 'that writes the badges'), off('rooms', 'for the doctors')],
};

const release = (name: ServiceName, version: string, words: Pick<Variant, 'cause' | 'repair'>): Variant => ({
  at: name,
  ...words,
  turn: ({ programs }) => programs[name].install('m.weber', version),
  isLeft: ({ programs }) => programs[name].versions.at(-1) === version,
});

export const badRelease: Breakdown = {
  id: 'bad-release',
  place: 'check-in',
  title: 'Install a broken release',
  about: 'The new version of a program passed every test. In real life it fails, but only for some people.',
  level: 2,
  variants: [
    release('front-desk', '2.4', {
      cause: 'Release 2.4 of the front desk only accepted names with the letters A to Z, so nobody called García or Müller could be checked in.',
      repair: 'Go back to release 2.3 of the front desk.',
    }),
    release('pharmacy', '3.3', {
      cause: 'Release 3.3 of the pharmacy read birth years with two digits, so everybody born before 1950 had an age below zero.',
      repair: 'Go back to release 3.2 of the pharmacy.',
    }),
  ],
};

export const wrongUnits: Breakdown = {
  id: 'wrong-units',
  place: 'lab',
  title: 'Send results in another unit',
  about: 'After an update the lab sends its values in another unit. Nothing fails, but a guard sees values that no living person can have.',
  level: 3,
  variants: [
    release('lab', '5.2', {
      cause: 'Release 5.2 of the lab sent glucose in mg/dL and not in mmol/L, so the values were 18 times too high and were held back.',
      repair: 'Go back to release 5.1 of the lab, then send the results again.',
    }),
    release('lab', '5.3', {
      cause: 'Release 5.3 of the lab sent hemoglobin in g/L and not in g/dL, so the values were ten times too high and were held back.',
      repair: 'Go back to release 5.1 of the lab, then send the results again.',
    }),
  ],
};

const keepsAll = (name: ServiceName, setting: string, words: Pick<Variant, 'cause' | 'repair'>): Variant => ({
  at: name,
  ...words,
  turn: ({ programs }) => programs[name].change('a.kovacs', setting, 'all'),
  isLeft: ({ programs }) => programs[name].setting(setting) === 'all',
});

export const memoryLeak: Breakdown = {
  id: 'memory-leak',
  place: 'doctors',
  title: 'Never throw anything away',
  about: 'A program keeps everything it has ever seen in its memory. It gets slower and slower, crashes, starts again, and so on.',
  level: 2,
  variants: [
    keepsAll('rooms', 'keep-charts', {
      cause: 'A setting made the program for the doctors keep every chart in its memory until it crashed, again and again.',
      repair: 'Set keep-charts back to 15 and restart the program.',
    }),
    keepsAll('records', 'keep-answers', {
      cause: 'A setting made the database keep every answer in its memory until it crashed, again and again.',
      repair: 'Set keep-answers back to 50 and restart the database.',
    }),
  ],
};
