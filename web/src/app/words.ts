import type { Place, Snapshot } from '../../../api/src/contract';

/** In the order of a visit */
export const PLACES: Place[] = [
  'check-in',
  'waiting-room',
  'doctors',
  'lab',
  'pharmacy',
  'server-room',
];

export const PLACE_NAMES: Record<Place, string> = {
  'check-in': 'Check-in',
  'waiting-room': 'Waiting room',
  doctors: 'Doctors',
  lab: 'Lab',
  pharmacy: 'Pharmacy',
  'server-room': 'Server room',
};

/** '1 person', '14 people' */
export const people = (count: number): string => (count === 1 ? '1 person' : `${count} people`);

/** 'glm-4.7-flash' for '@cf/zai-org/glm-4.7-flash'. A run can have had two models: 'a and b'. */
export const nameModels = (models: string): string =>
  models
    .split(' and ')
    .map((model) => model.split('/').at(-1))
    .join(' and ');

export const countWaiting = ({ places, outside }: Snapshot): number =>
  places.reduce((sum, { waiting }) => sum + waiting, outside);
