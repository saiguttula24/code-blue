import type { Task } from '../kernel/task';
import type { SignedIn } from '../network/asking';
import type { Blueprint } from '../network/blueprint';
import type { Measured } from '../network/requests';
import { passwordOf, safety } from '../network/settings';
import { writeResult } from './result-message';

interface Code {
  /** Brings what the analyzer has measured into the units of the records */
  toRecords(measured: Measured): Measured;
}

interface Sample {
  visit: number;
  patient: number;
  name: string;
  /** Exactly what the analyzer said. With this, a result can be sent again, and nobody has to give blood twice. */
  measured: string;
}

const SAMPLES = `
  SELECT orders.visit, orders.patient, patients.name, orders.measured
  FROM orders JOIN patients ON patients.id = orders.patient WHERE orders.measured IS NOT NULL`;
export const MISSING_RESULTS = `${SAMPLES} AND NOT EXISTS (SELECT 1 FROM results WHERE results.visit = orders.visit)`;

/** The analyzer measures glucose in mg/dL, the records keep mmol/L */
const toRecords = (measured: Measured) => ({ ...measured, glucose: measured.glucose / 18 });

/** Has samples tested by the analyzer, and sends the results to the records */
export const lab: Blueprint<'lab', Code> = {
  name: 'lab',
  address: '10.0.4.13',
  releases: [
    { version: '5.0', title: 'Labels with a bar code', code: { toRecords } },
    { version: '5.1', title: 'All values in one message', code: { toRecords } },
    { version: '5.2', title: 'Ready for the new software of the analyzer', code: { toRecords: (measured) => measured } },
    {
      version: '5.3',
      title: 'Hemoglobin as in the new guideline',
      code: { toRecords: (measured) => ({ ...toRecords(measured), hemoglobin: measured.hemoglobin * 10 }) },
    },
  ],
  version: '5.1',
  settings: {
    'certificate-check': safety('lab takes results from everybody who claims to be the analyzer.'),
    'database-password': passwordOf(3),
  },
  serve(my) {
    function* sendResult(sender: SignedIn, { visit, patient, name, measured }: Sample): Task {
      const values = my.code.toRecords(JSON.parse(measured) as Measured);
      yield* sender.ask('messages', 'send', { id: `L-${visit}`, body: writeResult({ visit, patient, measured: values }, name) });
    }

    return {
      testSample: {
        failure: ({ visit }) => `Sample of visit ${visit} not tested`,
        *work({ chair, visit }) {
          const nurse = yield* my.signIn(chair);
          const measured = yield* nurse.ask('analyzer', 'measure', visit);
          yield* nurse.query('UPDATE orders SET measured = ? WHERE visit = ?', JSON.stringify(measured), visit);
          const [sample] = yield* nurse.query<Sample>(`${SAMPLES} AND orders.visit = ?`, visit);
          if (!sample) throw new Error('there is no order for it');
          yield* sendResult(nurse, sample);
          my.log.info(`Sample of visit ${visit} tested, result sent`);
        },
      },
      finishedSince: {
        failure: () => 'New results not found',
        *work(visit) {
          const screen = yield* my.signIn('screen');
          const finished = yield* screen.query<{ visit: number }>('SELECT visit FROM results WHERE visit >= ?', visit);
          return finished.map((result) => result.visit);
        },
      },
      sendAgain: {
        failure: () => 'Results not sent again',
        *work() {
          const me = yield* my.signIn(my.name);
          const missing = yield* me.query<Sample>(MISSING_RESULTS);
          for (const sample of missing) yield* sendResult(me, sample);
          return missing.length;
        },
      },
    };
  },
};
