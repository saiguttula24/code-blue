// Breaks around the database: its indexes, its locks, its passwords and its disk

import type { ServiceName } from '../../contract';
import { count } from '../network/words';
import { FIND_PATIENT } from '../programs/front-desk';
import { EARLIER_RESULTS } from '../programs/rooms';
import type { Report } from '../records/records';
import type { Breakdown, Variant } from './fault';

/** `search` is the statement that needs the index. Any index that helps it is as good as the one from before. */
const withoutIndex = (table: string, search: string, words: Pick<Variant, 'cause' | 'repair'>): Variant => ({
  at: 'records',
  ...words,
  turn({ records: { store }, journal }) {
    const indexes = store.run("SELECT name FROM sqlite_master WHERE type = 'index' AND tbl_name = ?", table);
    for (const { name } of indexes) store.run(`DROP INDEX ${name}`);
    store.forgetPlans();
    journal.note('night job', `records: cleaned up, ${count(indexes.length, 'object')} removed`);
  },
  isLeft: ({ records: { store } }) => store.plan(search).some((step) => step.startsWith('SCAN')),
});

export const missingIndex: Breakdown = {
  id: 'missing-index',
  place: 'server-room',
  title: 'Delete an index of the database',
  about: 'Like a phone book in random order. To find one name, the computer has to read every line.',
  level: 2,
  variants: [
    withoutIndex('patients', FIND_PATIENT, {
      cause: 'The index on the names of the patients was gone, so every search read all 48,000 lines and kept the database busy.',
      repair: 'Create the index on patients (name) again.',
    }),
    withoutIndex('results', EARLIER_RESULTS, {
      cause: 'The index on the patients of the results was gone, so every chart read all 24,000 results and kept the database busy.',
      repair: 'Create the index on results (patient) again.',
    }),
  ],
};

const talkative = (name: ServiceName, title: string): Variant => ({
  at: name,
  cause: `The program ${title} wrote down every detail of its work until the disk was full, and then nothing could be stored any more.`,
  repair: 'Set log-level back to normal, then delete the debug logs.',
  turn: ({ programs }) => programs[name].change('p.lindgren', 'log-level', 'debug'),
  isLeft: ({ programs }) => programs[name].setting('log-level') === 'debug',
});

export const fullDisk: Breakdown = {
  id: 'full-disk',
  place: 'server-room',
  title: 'Fill the disk',
  about: 'A program writes a diary of everything it does, until there is no room left to store anything else.',
  level: 2,
  variants: [talkative('lab', 'of the lab'), talkative('badges', 'that writes the badges')],
};

const endless = (report: Report): Variant => ({
  at: 'records',
  cause: `The report "${report.title}" did not end and held the lock on the table ${report.table}, so nobody else could write there.`,
  repair: `Stop the session ${report.session}.`,
  turn({ records, journal }) {
    records.reports.push(report);
    journal.note('t.okada', `records: report "${report.title}" started`);
  },
  isLeft: ({ records }) => records.reports.some(({ session }) => session === report.session),
});

export const stuckReport: Breakdown = {
  id: 'stuck-report',
  place: 'server-room',
  title: 'Start a report that never ends',
  about: 'It reads a table for hours and lets nobody write there meanwhile. Everybody else has to wait.',
  level: 2,
  variants: [
    endless({ session: 'S-701', title: 'monthly statistics', table: 'visits' }),
    endless({ session: 'S-702', title: 'values for the health office', table: 'results' }),
  ],
};

const outdated = (name: ServiceName, old: string, valid: string, title: string): Variant => ({
  at: name,
  cause: `The database had a new password for ${name}, but the program ${title} still used the old one.`,
  repair: `Set the password of the program ${name} to ${valid}.`,
  turn({ records, programs, journal }) {
    records.passwords.set(name, valid);
    journal.note('yearly rotation', `records: new password for user ${name}, ${valid}`);
    // After a repair the program knows it already. Then somebody brings an old configuration back.
    if (programs[name].setting('database-password') === valid) programs[name].change('restored backup', 'database-password', old);
  },
  isLeft: ({ records, programs }) => records.passwords.get(name) !== programs[name].setting('database-password'),
});

export const oldPassword: Breakdown = {
  id: 'old-password',
  place: 'server-room',
  title: 'Change a password and tell nobody',
  about: 'The database gets a new password. One program still has the old one and stands in front of a locked door.',
  level: 2,
  variants: [
    outdated('messages', 'version 5', 'version 6', 'that stores the results'),
    outdated('badges', 'version 7', 'version 8', 'that writes the badges'),
  ],
};
