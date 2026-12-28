import type { PlaceView } from '../../contract';
import { duration } from '../network/words';
import type { Moment, Visitor } from '../people/floor';

export const PLACES = ['check-in', 'waiting-room', 'doctors', 'lab', 'pharmacy'] as const;
export type PublicPlace = (typeof PLACES)[number];

/** What people notice at a place, and never why */
export interface Feeling extends PlaceView {
  place: PublicPlace;
  late: number;
  /** People who could not be helped lately, and those who could */
  failed: number;
  helped: number;
  /** The words for an alarm, when it is bad enough */
  complaint: string;
}

export const WORDS: Record<PublicPlace, { title: string; failed: string; late: string }> = {
  'check-in': { title: 'Check-in', failed: 'cannot be checked in', late: 'to be checked in' },
  'waiting-room': { title: 'Waiting room', failed: '', late: 'for a doctor' },
  doctors: { title: 'Doctors', failed: 'cannot be treated', late: 'for their treatment' },
  lab: { title: 'Lab', failed: 'cannot give a sample', late: 'for their result' },
  pharmacy: { title: 'Pharmacy', failed: 'do not get their medicine', late: 'for their medicine' },
};

/** Failures are felt for so many milliseconds */
const LATELY = 10_000;

export function feel(place: PublicPlace, everybody: Visitor[], moments: readonly Moment[], now: number, lately = LATELY): Feeling {
  const here = everybody.filter(({ at }) => at === place);
  const late = here.filter(({ isLate }) => isLate);
  const recent = moments.filter((moment) => moment.place === place && moment.at > now - lately);
  // Only the last try of a person counts
  const tries = new Map(recent.map(({ person, isDone }) => [person, isDone]));
  const helped = [...tries.values()].filter(Boolean).length;
  const failed = tries.size - helped;
  return {
    place,
    state: failed + late.length === 0 ? 'fine' : failed + late.length > 1 && helped === 0 ? 'down' : 'slow',
    waiting: here.filter(({ state }) => state === 'waiting').length,
    late: late.length,
    failed,
    helped,
    complaint: complain(place, failed, tries.size, late.map(({ since }) => now - since)),
  };
}

function complain(place: PublicPlace, failed: number, tried: number, waits: number[]): string {
  const { title, failed: problem, late } = WORDS[place];
  if (failed > 1) return `${title}: ${failed} of ${tried} people ${problem}.`;
  if (waits.length < 2) return '';
  return `${title}: ${waits.length} people wait much longer than usual ${late}, the longest for ${duration(Math.max(...waits))}.`;
}
