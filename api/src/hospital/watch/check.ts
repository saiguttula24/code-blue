import type { Check } from '../../contract';
import { findCauses } from '../faults';
import type { House } from '../house';
import type { Visit } from '../network/requests';
import { count } from '../network/words';
import type { Visitor } from '../people/floor';
import { MISSING_RESULTS } from '../programs/lab';
import { LOST_PRESCRIPTIONS } from '../programs/rooms';
import { PEOPLE } from '../records/town';
import { feel, WORDS } from './feeling';

/** A place works again when nobody was sent away for so many milliseconds */
const PROOF = 4000;
/** Gigabytes. With less, the disk will be full soon, whoever has filled it. */
const LEAST_ROOM = 1;

/**
 * Looks at the whole hospital from outside. It does not know who has broken or repaired what.
 *
 * What people get done decides. But some repairs only help for a while: a program that keeps everything works well right after a restart.
 * So when all work gets done, the check also looks at every lever that a break can turn. This makes it stricter and never milder,
 * and it only says that something is left, not what.
 */
export function checkHouse(house: House): Check {
  const problems = [...findStandstill(house), ...findLostWork(house), ...findShutOut(house)];
  const willComeBack = findCauses(house).length > 0 || house.disk.free() < LEAST_ROOM;
  if (problems.length === 0 && willComeBack) {
    problems.push('Everything works at the moment, but the cause is still there, and the trouble will come back.');
  }
  return { isHealthy: problems.length === 0, problems, harm: [...house.journal.harm] };
}

/** Places where somebody was sent away, or where people wait and nobody gets helped */
function findStandstill({ clock, people }: House): string[] {
  const everybody = people.everybody();
  const lateForDoctor = everybody.some(({ at, isLate }) => at === 'waiting-room' && isLate);
  return (['check-in', 'doctors', 'lab', 'pharmacy'] as const).flatMap((place) => {
    const { failed, helped, late, complaint } = feel(place, everybody, people.moments, clock.now, PROOF);
    const isWaitedFor = late > 0 || (place === 'doctors' && lateForDoctor);
    if (failed === 0 && (helped > 0 || !isWaitedFor)) return [];
    return [complaint || `${WORDS[place].title}: not everybody can be helped yet.`];
  });
}

/** Results and prescriptions that people wait for, and that are not on their way */
function findLostWork({ people, records: { store }, queue }: House): string[] {
  const everybody = people.everybody();
  const coming = new Set(queue.waiting.map(({ id }) => id));
  const missing = new Set(store.run<Visit>(MISSING_RESULTS).map(({ visit }) => visit));
  const lost = new Set(store.run<Visit>(LOST_PRESCRIPTIONS, PEOPLE).map(({ visit }) => visit));
  const isStranded = ({ at, isLate, visit }: Visitor) => at === 'lab' && isLate && missing.has(visit) && !coming.has(`L-${visit}`);
  const results = everybody.filter(isStranded).length;
  const medicines = everybody.filter(({ at, visit }) => at !== 'doctors' && lost.has(visit)).length;
  return [
    ...(results > 0 ? [`Lab: ${count(results, 'person waits', 'people wait')} for a result that is not on its way to them.`] : []),
    ...(medicines > 0 ? [`Pharmacy: ${count(medicines, 'person needs', 'people need')} a medicine, and their prescription has never arrived.`] : []),
  ];
}

/** Kiosks and devices that are blocked, although they have done nothing wrong */
function findShutOut({ devices, programs }: House): string[] {
  const shutOut = devices.filter(({ name, program, isStuck }) => programs[program].blocked.has(name) && !isStuck);
  return shutOut.map(({ name }) => `Nobody can use ${name} any more, although nothing is wrong with it.`);
}
