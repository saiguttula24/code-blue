import type { Blueprint } from '../network/blueprint';
import { passwordOf, safety } from '../network/settings';

interface Code {
  /** Brings a name into the form of the patient list */
  readName(text: string): string;
}

const readName = (text: string) => text.trim().replace(/\s+/g, ' ');

function readCheckedName(text: string): string {
  const strange = /[^A-Za-z ]/.exec(text);
  if (strange) throw new Error(`unexpected character "${strange[0]}" at position ${strange.index + 1} of the name`);
  return readName(text);
}

export const FIND_PATIENT = 'SELECT id FROM patients WHERE name = ? AND born = ?';
const OPEN_VISIT = 'INSERT INTO visits (patient, consent) VALUES (?, ?) RETURNING id';

const consentOf = (name: string, desk: string) =>
  `${name} agrees that the hospital keeps the data of this visit and shows it to the people who treat them. Signed at ${desk}.`;

/** Milliseconds */
const PRINT_WRISTBAND = 60;
const FIND_THE_WAY = 25;

/** Checks people in, and shows them the way */
export const frontDesk: Blueprint<'front-desk', Code> = {
  name: 'front-desk',
  address: '10.0.4.11',
  releases: [
    { version: '2.2', title: 'Kiosks show the way', code: { readName } },
    { version: '2.3', title: 'Larger letters on wristbands', code: { readName } },
    { version: '2.4', title: 'Fewer typing errors in names', code: { readName: readCheckedName } },
  ],
  version: '2.3',
  settings: {
    'certificate-check': safety('front-desk talks to everybody who claims to be the insurance.'),
    'database-password': passwordOf(4),
  },
  serve: (my) => ({
    checkIn: {
      failure: ({ name }) => `Check-in of ${name} failed`,
      *work({ desk, name, born }) {
        const clerk = yield* my.signIn(desk);
        const [patient] = yield* clerk.query<{ id: number }>(FIND_PATIENT, my.code.readName(name), born);
        if (!patient) throw new Error('not in the patient list');
        yield* clerk.ask('insurance', 'checkCard', patient.id);
        const [visit] = yield* clerk.query<{ id: number }>(OPEN_VISIT, patient.id, consentOf(name, desk));
        if (!visit) throw new Error('the visit got no number');
        yield* my.work(PRINT_WRISTBAND);
        my.log.info(`Patient ${patient.id} checked in at ${desk}, visit ${visit.id}`);
        return { visit: visit.id, patient: patient.id };
      },
    },
    showTheWay: {
      failure: (ticket) => `No way found for ticket ${ticket}`,
      *work(ticket, kiosk) {
        yield* my.work(FIND_THE_WAY);
        if (ticket % 41 === 0) my.log.warning(`Ticket ${ticket} was hard to read at ${kiosk}`);
      },
    },
  }),
};
