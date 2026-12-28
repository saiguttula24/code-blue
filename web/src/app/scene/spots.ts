import type { Place } from '../../../../api/src/contract';
import {
  BACK,
  FRONT,
  LEFT,
  RIGHT,
  DOCTOR_ROOMS,
  FOOTPRINT,
  FURNITURE,
  LAB_BENCH,
  LAB_CHAIRS,
  WAITING_CHAIRS,
  row,
  type Piece,
  type Point,
} from './floor-plan';

export type { Point };

/** A place for one person. turn: where they look, 0 is towards the garden, in radians. */
export interface Spot extends Point {
  turn: number;
  /** The height of the seat. People who stand have none. */
  seat?: number;
}

const stand = (x: number, z: number, turn = FRONT): Spot => ({ x, z, turn });
const onChair = ({ x, z, turn }: Piece): Spot => ({ x, z, turn, seat: 0.205 });
/** In another order, so that the first people do not all sit in one row. The step has no divisor in common with the length. */
const mixed = <T>(list: T[], step: number): T[] =>
  list.map((_, i) => list[(i * step) % list.length]);

/** Two people fit at every desk. The second ones come when both desks are taken. */
export const SERVED: Record<'check-in' | 'doctors' | 'lab' | 'pharmacy', Spot[]> = {
  'check-in': [4.12, 6.02, 4.78, 6.68].map((x) => stand(x, 7.5, BACK)),
  doctors: mixed(
    DOCTOR_ROOMS.map((x) => ({ x: x + 0.96, z: 0.46, turn: FRONT, seat: 0.27 })),
    3,
  ),
  lab: mixed(
    LAB_CHAIRS.map(({ x, z }) => ({ x, z: z + 0.02, turn: FRONT, seat: 0.21 })),
    3,
  ),
  pharmacy: [12.78, 13.98, 13.38, 14.58].map((x) => stand(x, 1.97, BACK)),
};

/** Queues: the first one is next, and everybody moves up. */
export const QUEUES: Record<'check-in' | 'pharmacy', Spot[]> = {
  'check-in': [
    ...row(6.95, -0.5, 6).map((x) => stand(x, 8.24, RIGHT)),
    stand(3.85, 8.55, BACK),
    ...row(4.2, 0.5, 7).map((x) => stand(x, 8.93, LEFT)),
    ...row(9.85, 0.5, 6).map((z) => stand(7.75, z, BACK)),
  ],
  pharmacy: [
    ...row(12.55, 0.5, 5).map((x) => stand(x, 2.74, LEFT)),
    ...row(14.55, -0.5, 8).map((x) => stand(x, 3.45, RIGHT)),
  ],
};

const WAITING_STANDS = [
  [1.0, 3.3],
  [1.9, 5.6],
  [5.55, 4.4],
  [8.75, 4.2],
  [1.6, 3.6],
  [5.5, 5.2],
  [8.8, 5.0],
  [2.55, 4.7],
  [0.95, 5.7],
  [8.7, 3.4],
];

/** Here everybody keeps the place they found until they are called. */
export const SEATS: Record<'waiting-room' | 'lab', Spot[]> = {
  'waiting-room': [
    ...mixed(WAITING_CHAIRS.map(onChair), 7),
    ...WAITING_STANDS.map(([x, z], i) => stand(x, z, i * 1.9)),
  ],
  lab: [
    ...mixed(LAB_BENCH.map(onChair), 5),
    ...[stand(11.7, 4.6), stand(11.75, 5.15, BACK), stand(12.5, 5.2, BACK), stand(13.4, 5.2, BACK)],
    ...row(5.7, 0.5, 7).map((z) => stand(10.12, z, BACK)),
  ],
};

function isBuiltOn({ x, z }: Point): boolean {
  return FURNITURE.some((piece) => {
    const [w, d] = FOOTPRINT[piece.kind];
    return Math.abs(piece.x - x) < w / 2 + 0.24 && Math.abs(piece.z - z) < d / 2 + 0.24;
  });
}

const inGarden: Spot[] = Array.from({ length: 90 }, (_, i) => {
  const [column, line] = [i % 18, Math.floor(i / 18)];
  const x = 0.05 + column * 0.84 + (line % 2) * 0.4 + Math.sin(i * 5.1) * 0.12;
  return stand(x, 10.35 + line * 0.48 + Math.cos(i * 3.7) * 0.1, BACK + Math.sin(i * 2.3) * 0.9);
}).filter((spot) => (spot.x < 7 || spot.x > 10) && spot.x < 15.2 && !isBuiltOn(spot));

const nearest = (x: number, z: number) =>
  [...inGarden].sort((a, b) => Math.hypot(a.x - x, a.z - z) - Math.hypot(b.x - x, b.z - z));

/** Whoever does not fit in waits in the garden, not far from the door, on the side of the place they wait for. */
export const GARDEN: Record<'left' | 'right', Spot[]> = {
  left: nearest(6.6, 10.4),
  right: nearest(10.2, 10.4),
};

/** Just came in */
export const DOORSTEP: Spot[] = [
  stand(8.0, 8.9, BACK),
  stand(8.6, 8.75, BACK),
  stand(8.3, 8.2, BACK),
  stand(8.95, 8.25, BACK),
];

/** Where figures are put on the model, and where they are taken away */
export const ARRIVE: Spot = stand(7.8, 12.55, BACK);
export const LEAVE: Spot = stand(8.95, 12.55, FRONT);

/** Where the engineer works. With more than one spot, it goes from one to the next. */
export const REPAIRS: Record<Place, Spot[]> = {
  'check-in': [stand(5.02, 6.6), stand(5.8, 6.6)],
  'waiting-room': [stand(4.0, 5.25, BACK), stand(7.1, 5.25, BACK)],
  doctors: [stand(DOCTOR_ROOMS[4] + 0.94, 1.86, RIGHT), stand(DOCTOR_ROOMS[2] + 0.94, 1.86, RIGHT)],
  lab: [stand(12.95, 7.4, BACK), stand(13.95, 7.4, BACK), stand(12.05, 6.5, RIGHT)],
  pharmacy: [stand(13.7, 1.02), stand(13.08, 1.02)],
  'server-room': [
    stand(0.98, 7.35, LEFT),
    stand(0.98, 8.55, LEFT),
    stand(0.98, 6.95, LEFT),
    stand(0.98, 7.95, LEFT),
  ],
};

interface Care {
  patient: Spot;
  spot: Spot;
}

/** Somebody of the staff: where they work when nobody needs them, and where they stand to look after a patient */
interface Post {
  rest: Spot;
  care: Care[];
}

const beside = (patient: Spot, x: number, z: number): Care => ({
  patient,
  spot: { x, z, turn: Math.atan2(patient.x - x, patient.z - z) },
});

const [desks, chairs, counters] = [SERVED['check-in'], SERVED.lab, SERVED.pharmacy];

export const POSTS: Post[] = [
  ...desks.map((patient) => ({
    rest: stand(patient.x, 6.56),
    care: [beside(patient, patient.x, 6.62)],
  })),
  ...SERVED.doctors.map((patient) => ({
    rest: stand(patient.x, 1.42, RIGHT),
    care: [beside(patient, patient.x - 0.54, 0.98)],
  })),
  ...[
    [chairs[0], chairs[2]],
    [chairs[1], chairs[3]],
  ].map((patients, i) => ({
    rest: i ? stand(14.38, 8.3, RIGHT) : stand(12.1, 6.2, RIGHT),
    care: patients.map((patient) => beside(patient, patient.x, patient.z + 0.7)),
  })),
  ...[
    [counters[0], counters[2]],
    [counters[1], counters[3]],
  ].map((patients, i) => ({
    rest: stand(i ? 14.3 : 12.7, 0.6, BACK + i * 0.3),
    care: patients.map((patient) => beside(patient, patient.x, 1.04)),
  })),
];
