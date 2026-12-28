import type { Blueprint } from '../network/blueprint';
import type { Chart, Measured, Prescription } from '../network/requests';
import { numberUpTo, oneOf, passwordOf } from '../network/settings';
import { PEOPLE } from '../records/town';

const FIND_PERSON = 'SELECT name, born, allergy FROM patients WHERE id = ?';
export const EARLIER_RESULTS = 'SELECT glucose, creatinine, hemoglobin FROM results WHERE patient = ? ORDER BY visit DESC LIMIT 5';
const ORDER_TEST = 'INSERT OR IGNORE INTO orders (visit, patient, doctor) VALUES (?, ?, ?)';
const NOTE_MEDICINE = 'UPDATE visits SET medicine = ? WHERE id = ?';

/** Prescribed today, but not in the pharmacy */
export const LOST_PRESCRIPTIONS = `
  SELECT visits.id AS visit, visits.patient, visits.medicine
  FROM visits LEFT JOIN prescriptions ON prescriptions.visit = visits.id
  WHERE visits.id > ? AND visits.medicine IS NOT NULL AND prescriptions.visit IS NULL`;

/** Megabytes of a chart with all its pictures, and milliseconds to draw it */
const CHART = 24;
const DRAW_CHART = 80;

/** Opens charts for the doctors and saves what they decide */
export const rooms: Blueprint<'rooms', null> = {
  name: 'rooms',
  address: '10.0.4.12',
  releases: [
    { version: '4.0', title: 'Allergies in red', code: null },
    { version: '4.1', title: 'Earlier results as a curve', code: null },
    { version: '4.2', title: 'Birthday in the title of the chart', code: null },
  ],
  version: '4.1',
  memory: 400,
  settings: {
    'requests-at-once': numberUpTo(500, 24),
    'keep-charts': oneOf('15', '10', 'all'),
    'database-password': passwordOf(2),
  },
  serve: (my) => ({
    openChart: {
      failure: ({ visit }) => `Chart of visit ${visit} does not open`,
      *work({ room, visit, patient }) {
        const doctor = yield* my.signIn(room);
        const [person] = yield* doctor.query<Omit<Chart, 'earlier'>>(FIND_PERSON, patient);
        if (!person) throw new Error(`there is no patient ${patient}`);
        const earlier = yield* doctor.query<Measured>(EARLIER_RESULTS, patient);
        yield* my.work(DRAW_CHART);
        my.remember('keep-charts', CHART);
        my.log.info(`Chart of patient ${patient} opened in ${room}, visit ${visit}`);
        if (patient % 23 === 0) my.log.warning(`Chart of patient ${patient} has ${40 + (patient % 30)} pictures`);
        return { ...person, earlier };
      },
    },
    refreshChart: {
      failure: ({ visit }) => `Chart of visit ${visit} not refreshed`,
      *work() {
        yield* my.work(DRAW_CHART / 4);
        my.remember('keep-charts', CHART);
      },
    },
    saveVisit: {
      failure: ({ visit }) => `Visit ${visit} not saved`,
      *work({ room, visit, patient, needsLab, medicine }) {
        const doctor = yield* my.signIn(room);
        if (needsLab) yield* doctor.query(ORDER_TEST, visit, patient, room);
        yield* doctor.query(NOTE_MEDICINE, medicine, visit);
        yield* doctor.ask('pharmacy', 'prescribe', { visit, patient, medicine });
        my.log.info(`Prescription for patient ${patient} sent, pharmacy says it has arrived`);
      },
    },
    sendAgain: {
      failure: () => 'Prescriptions not sent again',
      *work() {
        const me = yield* my.signIn(my.name);
        const lost = yield* me.query<Prescription>(LOST_PRESCRIPTIONS, PEOPLE);
        for (const prescription of lost) yield* me.ask('pharmacy', 'prescribe', prescription);
        return lost.length;
      },
    },
  }),
};
