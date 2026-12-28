import type { Place, ServiceName } from '../../../../api/src/contract';

/** One unit is the height of a grown-up. x runs along the back wall to the right, z from the back wall to the garden. */
export interface Point {
  x: number;
  z: number;
}

export interface Box {
  x0: number;
  z0: number;
  x1: number;
  z1: number;
}

/** Something that stands in the building. turn: where its front looks, 0 is towards the garden, in radians. */
export interface Piece extends Point {
  kind: Kind;
  turn: number;
}

export type Kind =
  | 'chair'
  | 'lab-chair'
  | 'bed'
  | 'writing-desk'
  | 'front-desk'
  | 'counter'
  | 'shelves'
  | 'machine'
  | 'bench-top'
  | 'cabinet'
  | 'table'
  | 'floor-lamp'
  | 'plant'
  | 'barrier'
  | 'green-tree'
  | 'birch-tree'
  | 'planter'
  | 'garden-bench'
  | 'ambulance';

/** Width and depth of a piece, seen from its front */
export const FOOTPRINT: Record<Kind, [number, number]> = {
  chair: [0.4, 0.4],
  'lab-chair': [0.5, 0.62],
  bed: [1.12, 0.46],
  'writing-desk': [0.62, 0.28],
  'front-desk': [1.5, 0.44],
  counter: [2.45, 0.4],
  shelves: [2.85, 0.3],
  machine: [2.3, 1.2],
  'bench-top': [1.6, 0.4],
  cabinet: [0.38, 0.52],
  table: [0.72, 0.44],
  'floor-lamp': [0.2, 0.2],
  plant: [0.3, 0.3],
  barrier: [3.1, 0.05],
  'green-tree': [0.3, 0.3],
  'birch-tree': [0.3, 0.3],
  planter: [1.6, 0.3],
  'garden-bench': [1.1, 0.32],
  ambulance: [2.1, 0.92],
};

export const FRONT = 0;
export const LEFT = -Math.PI / 2;
export const RIGHT = Math.PI / 2;
export const BACK = Math.PI;

export const BUILDING: Box = { x0: 0, z0: 0, x1: 15, z1: 9.4 };
export const BOARD: Box = { x0: -0.6, z0: -0.6, x1: 15.6, z1: 12.9 };
const LOW = 0.6;
export const TALL = 1.75;

export const row = (from: number, step: number, count: number) =>
  Array.from({ length: count }, (_, i) => from + step * i);

/** 'x z, x z' */
const points = (text: string): Point[] =>
  text.split(', ').map((pair) => {
    const [x, z] = pair.split(' ').map(Number);
    return { x, z };
  });

const ROOM = 1.5;
/** The left edge of every doctor's room */
export const DOCTOR_ROOMS = row(0, ROOM, 8);

// ---------------------------------------------------------------- walls

export interface Wall extends Box {
  height: number;
}

const wall = (x0: number, z0: number, x1: number, z1: number, height = LOW): Wall => ({
  x0,
  z0,
  x1,
  z1,
  height,
});

/** Two tall walls behind the rooms, for light and shadow. All others are low, so that one sees everything. */
export const LEFT_WALL = wall(-0.16, -0.16, 0, 9.48, TALL);
export const BACK_WALL = wall(0, -0.16, 15.16, 0, TALL);

export const LOW_WALLS: Wall[] = [
  // doctors: every room is open at its left front corner
  ...DOCTOR_ROOMS.map((x) => wall(x + 0.8, 2.26, x + ROOM + 0.04, 2.35)),
  ...DOCTOR_ROOMS.map((x) => wall(x + ROOM - 0.04, 0, x + ROOM + 0.04, 2.26)),
  // pharmacy
  wall(10.35, 4.1, 15, 4.2),
  // lab
  wall(11.85, 5.45, 15, 5.55),
  wall(10.35, 5.45, 10.45, 9.32),
  // check-in and server room
  wall(0, 6.1, 8.25, 6.2),
  wall(3.05, 6.2, 3.15, 7.5),
  wall(3.05, 8.25, 3.15, 9.32),
  // outside
  wall(0, 9.32, 7.3, 9.48),
  wall(9.4, 9.32, 15.16, 9.48),
  wall(15, 0, 15.16, 9.32),
];

/** A place can have more than one room. Each room has a lamp, whose light stays inside and fades out at the open sides. */
export interface Room extends Box {
  place: Place;
  /** Where its lamp shines, how far, and how bright */
  lamp: Point & { reach: number; strength: number };
  /** How far the light fades at the left, back, right and front side. 0: there is a wall. */
  fade: [number, number, number, number];
}

const room = (
  place: Place,
  box: Box,
  lamp: Point,
  reach: number,
  fade: Room['fade'],
  strength = 1,
): Room => ({ place, ...box, lamp: { ...lamp, reach, strength }, fade });

export const ROOMS: Room[] = [
  ...DOCTOR_ROOMS.map((x) =>
    room(
      'doctors',
      { x0: x + 0.02, z0: 0, x1: x + ROOM - 0.02, z1: 2.3 },
      { x: x + 1.05, z: 1.2 },
      1.05,
      [0, 0, 0, 0.3],
    ),
  ),
  room(
    'waiting-room',
    { x0: 0, z0: 2.9, x1: 9.2, z1: 6.15 },
    { x: 5.5, z: 5.0 },
    3.4,
    [0, 0.8, 1.0, 0],
  ),
  room(
    'check-in',
    { x0: 3.1, z0: 6.15, x1: 9.2, z1: 9.4 },
    { x: 5.4, z: 7.2 },
    2.4,
    [0, 0, 1.2, 0],
  ),
  room('pharmacy', { x0: 11.2, z0: 0, x1: 15, z1: 4.15 }, { x: 13.6, z: 1.7 }, 2.2, [0.9, 0, 0, 0]),
  room('lab', { x0: 10.4, z0: 5.5, x1: 15, z1: 9.4 }, { x: 13.2, z: 7.8 }, 2.4, [0, 0.2, 0, 0]),
  room('lab', { x0: 10.1, z0: 4.15, x1: 15, z1: 5.5 }, { x: 13.4, z: 4.9 }, 1.8, [0.8, 0, 0, 0]),
  room(
    'server-room',
    { x0: 0, z0: 6.15, x1: 3.1, z1: 9.4 },
    { x: 1.6, z: 7.8 },
    1.6,
    [0, 0, 0.3, 0],
    0.22,
  ),
];

/** The small lights of the model: the lamps of the rooms, one light for every program, and the one on the ambulance. 0 is no light. */
export const SERVICES: ServiceName[] = [
  'front-desk',
  'rooms',
  'lab',
  'pharmacy',
  'records',
  'messages',
  'badges',
];
export const lampGlow = (room: number): number => room + 1;
export const serviceGlow = (index: number): number => ROOMS.length + index + 1;
export const AMBULANCE_GLOW = ROOMS.length + SERVICES.length + 1;
export const GLOWS = AMBULANCE_GLOW + 1;

// ---------------------------------------------------------------- the lines on the floor

export interface FloorLine {
  place: Place;
  points: Point[];
  /** How much of the way from the entrance lies before it: branches begin later */
  from: number;
}

const line = (place: Place, from: number, way: string): FloorLine => ({
  place,
  from,
  points: points(way),
});
const HALLWAY = 2.9;
/** Lines go through the middle of the doors. */
const DOOR = 0.42;
const [SEVENTH, EIGHTH] = DOCTOR_ROOMS.slice(6).map((x) => x + DOOR);

export const LINES: FloorLine[] = [
  line('check-in', 0, '7.5 9.36, 7.5 7.9, 4.45 7.9, 4.45 7.5'),
  line('check-in', 0.55, '6.1 7.9, 6.35 7.9, 6.35 7.5'),
  line(
    'doctors',
    0,
    `7.66 9.36, 7.66 8.28, ${SEVENTH} 8.28, ${SEVENTH} ${HALLWAY}, ${DOOR} ${HALLWAY}, ${DOOR} 1.9`,
  ),
  ...DOCTOR_ROOMS.slice(1, 6)
    .map((x) => x + DOOR)
    .map((x, i) =>
      line('doctors', 0.9 - i * 0.09, `${x + 0.25} ${HALLWAY}, ${x} ${HALLWAY}, ${x} 1.9`),
    ),
  line('doctors', 0.5, `${SEVENTH} 3.3, ${SEVENTH} 1.9`),
  line(
    'doctors',
    0.5,
    `${SEVENTH} 3.3, ${SEVENTH} ${HALLWAY}, ${EIGHTH} ${HALLWAY}, ${EIGHTH} 1.9`,
  ),
  line('pharmacy', 0, '7.82 9.36, 7.82 8.44, 9.58 8.44, 9.58 3.06, 12.45 3.06, 12.45 2.35'),
  line('lab', 0, '7.98 9.36, 7.98 8.6, 9.74 8.6, 9.74 4.9, 11.1 4.9, 11.1 7.6'),
];

/** Lines are numbered from 1 on. 0: this place has none. */
const LINE_PLACES = [...new Set(LINES.map(({ place }) => place))];
export const lineNumber = (place: Place): number => LINE_PLACES.indexOf(place) + 1;

// ---------------------------------------------------------------- furniture

const piece = (kind: Kind, x: number, z: number, turn = FRONT): Piece => ({ kind, x, z, turn });

export const WAITING_CHAIRS: Piece[] = [
  ...row(3.1, 0.46, 5).map((x) => piece('chair', x, 3.8)),
  ...row(6.2, 0.46, 5).map((x) => piece('chair', x, 3.8)),
  ...row(3.1, 0.46, 5).map((x) => piece('chair', x, 5.8, BACK)),
  ...row(6.2, 0.46, 5).map((x) => piece('chair', x, 5.8, BACK)),
  ...row(3.72, 0.46, 5).map((z) => piece('chair', 0.28, z, RIGHT)),
];
export const LAB_BENCH: Piece[] = row(12.2, 0.46, 6).map((x) => piece('chair', x, 4.48));
export const LAB_CHAIRS: Piece[] = row(11.0, 0.98, 4).map((x) => piece('lab-chair', x, 8.36));

export const CABINETS: Piece[] = row(6.55, 0.4, 7).map((z) => piece('cabinet', 0.34, z, RIGHT));
export const MACHINE = piece('machine', 13.45, 6.55);

export const FURNITURE: Piece[] = [
  ...DOCTOR_ROOMS.map((x) => piece('bed', x + 0.84, 0.32)),
  ...DOCTOR_ROOMS.map((x) => piece('writing-desk', x + 1.3, 1.62, LEFT)),
  ...WAITING_CHAIRS,
  piece('table', 4.0, 4.8),
  piece('table', 7.1, 4.8),
  piece('floor-lamp', 5.57, 5.85),
  piece('plant', 2.62, 3.75),
  piece('plant', 2.62, 5.85),
  piece('front-desk', 4.45, 7.0),
  piece('front-desk', 6.35, 7.0),
  piece('barrier', 5.75, 8.6),
  piece('shelves', 13.52, 0.18),
  piece('counter', 13.74, 1.5),
  piece('floor-lamp', 14.75, 3.85),
  ...LAB_BENCH,
  MACHINE,
  ...LAB_CHAIRS,
  piece('bench-top', 14.77, 8.25, LEFT),
  ...CABINETS,
  piece('green-tree', 0.3, 10.3),
  piece('green-tree', 0.75, 12.05),
  piece('birch-tree', 2.5, 12.1),
  piece('birch-tree', 6.6, 10.35),
  piece('green-tree', 14.95, 10.25),
  piece('planter', 1.9, 9.85),
  piece('planter', 11.9, 9.85),
  piece('garden-bench', 4.4, 9.95),
  piece('ambulance', 13.0, 11.4),
];

// ---------------------------------------------------------------- ways

/** Where ways can turn. Two of them are connected when one can walk straight from one to the other. */
export const CROSSINGS: Point[] = [
  // garden and doors
  ...points('6.3 11.3, 3.6 11.1, 1.9 11.2, 0.3 11.4, 10.2 10.2, 12.6 10.4, 14.3 10.4, 10.7 12.4'),
  ...points('14.5 12.5, 7.8 12.5, 8.95 12.5, 7.8 10.3, 8.95 10.3, 7.75 9.4, 8.9 9.4, 7.75 8.6'),
  // check-in, behind the desks, and server room
  ...points('8.9 8.5, 7.6 7.88, 5.4 7.88, 3.6 7.88, 8.35 6.62, 3.55 6.62'),
  ...points('2.4 7.88, 1.1 7.88, 1.2 6.9, 1.2 8.7'),
  // the long hall and the waiting room
  ...points('9.58 7.9, 9.58 6, 9.62 4.85, 9.5 2.95'),
  ...points('8.75 6.1, 8.75 4.8, 5.55 4.75, 5.55 3.35, 2.45 4.8, 2.45 3.2, 1 4.75'),
  // doctors
  ...DOCTOR_ROOMS.map((x) => x + DOOR).flatMap((x) => points(`${x} 2.85, ${x} 1.3`)),
  // pharmacy, also behind the counter
  ...points('11.6 3.06, 12.27 2.4, 13.4 2.4, 14.7 2.4, 14.75 3.1, 12.27 1, 13.5 0.98'),
  // lab
  ...points('11.1 4.95, 12.8 5.05, 14.7 5.05, 11.1 6.2, 11.1 7.66, 11.98 7.66, 12.96 7.66'),
  ...points('14.38 7.66, 10.6 9, 11.49 9, 12.47 9, 13.45 9'),
];

/** What nobody can walk through */
export const OBSTACLES: Box[] = [
  LEFT_WALL,
  BACK_WALL,
  ...LOW_WALLS,
  ...FURNITURE.filter(({ kind }) => kind !== 'barrier').map(({ kind, x, z, turn }) => {
    const [w, d] = FOOTPRINT[kind];
    const isSideways = Math.abs(Math.sin(turn)) > 0.5;
    const [halfX, halfZ] = isSideways ? [d / 2, w / 2] : [w / 2, d / 2];
    return { x0: x - halfX, z0: z - halfZ, x1: x + halfX, z1: z + halfZ };
  }),
];

/** The number of the room there, -1 for none */
export const roomOf = ({ x, z }: Point): number =>
  ROOMS.findIndex(({ x0, z0, x1, z1 }) => x >= x0 && x <= x1 && z >= z0 && z <= z1);
