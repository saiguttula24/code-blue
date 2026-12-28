import type { Blueprint } from '../network/blueprint';
import { oneOf, passwordOf } from '../network/settings';

interface Code {
  ageOf(born: string): number;
}

/** What people get who are allergic to the medicine on their prescription. The doctors have agreed to it. */
const INSTEAD = { ibuprofen: 'paracetamol', penicillin: 'azithromycin' };

interface Prescribed {
  patient: number;
  medicine: string;
  born: string;
  allergy: keyof typeof INSTEAD | null;
}

const PRESCRIBED = `
  SELECT prescriptions.patient, prescriptions.medicine, patients.born, patients.allergy
  FROM prescriptions JOIN patients ON patients.id = prescriptions.patient WHERE prescriptions.visit = ?`;

const THIS_YEAR = 2026;

const ageOf = (born: string) => THIS_YEAR - Number(born.slice(0, 4));

/** The new form has a year with two digits. Up to 49 it is read as a year of this century. */
function ageFromShortYear(born: string): number {
  const year = Number(born.slice(2, 4));
  return THIS_YEAR - (year < 50 ? 2000 : 1900) - year;
}

/** Milliseconds until the robot has brought a box, and until a scanned box is found in the list */
const FETCH = 90;
const FIND_BOX = 25;

/** Takes prescriptions, checks allergies and age, and hands out medicine */
export const pharmacy: Blueprint<'pharmacy', Code> = {
  name: 'pharmacy',
  address: '10.0.4.14',
  releases: [
    { version: '3.1', title: 'Shelf numbers on the screen', code: { ageOf } },
    { version: '3.2', title: 'Shorter labels', code: { ageOf } },
    { version: '3.3', title: 'Dates as on the new forms', code: { ageOf: ageFromShortYear } },
  ],
  version: '3.2',
  settings: {
    'label-language': oneOf('English', 'Spanish', 'both'),
    'database-password': passwordOf(2),
  },
  serve: (my) => ({
    prescribe: {
      failure: ({ patient }) => `Prescription for patient ${patient} not stored`,
      *work({ visit, patient, medicine }) {
        const me = yield* my.signIn(my.name);
        yield* me.query('INSERT OR IGNORE INTO prescriptions (visit, patient, medicine) VALUES (?, ?, ?)', visit, patient, medicine);
        my.log.info(`Prescription for patient ${patient} arrived`);
      },
    },
    handOut: {
      failure: ({ visit }) => `No medicine for visit ${visit}`,
      *work({ counter, visit }) {
        const pharmacist = yield* my.signIn(counter);
        const [prescribed] = yield* pharmacist.query<Prescribed>(PRESCRIBED, visit);
        if (!prescribed) throw new Error('there is no prescription');
        const { patient, medicine, born, allergy } = prescribed;
        const age = my.code.ageOf(born);
        // This ends up in a log, where nobody needs the whole date of birth
        if (age < 0) throw new Error(`patient ${patient}, born ${born.slice(0, 4)}, would be ${age} years old`);
        yield* my.work(FETCH);
        const box = `${medicine === allergy ? INSTEAD[allergy] : medicine} for ${age < 12 ? 'children' : 'adults'}`;
        yield* pharmacist.query('UPDATE prescriptions SET handed_out = ? WHERE visit = ?', box, visit);
        my.log.info(`Medicine for patient ${patient} handed out at ${counter}`);
      },
    },
    scanBox: {
      failure: (code) => `Box ${code} not found`,
      *work(code, scanner) {
        yield* my.work(FIND_BOX);
        if (code % 41 === 0) my.log.warning(`Box ${code} was scanned twice by ${scanner}`);
      },
    },
  }),
};
