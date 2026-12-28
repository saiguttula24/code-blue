import type { BufferGeometry } from 'three';
import type { Charts } from './charts';
import { dice } from './dice';
import { paintLines } from './floor-lines';
import {
  BACK_WALL,
  BOARD,
  BUILDING,
  CABINETS,
  DOCTOR_ROOMS,
  FURNITURE,
  LEFT_WALL,
  LOW_WALLS,
  RIGHT,
  TALL,
  lampGlow,
  roomOf,
  serviceGlow,
  type Piece,
  type Wall,
} from './floor-plan';
import { BUILD } from './furniture';
import {
  BEECH,
  BIRCH,
  CLAY,
  COAL,
  CREAM,
  EDGE,
  FLOOR,
  GRAVEL,
  LAWN,
  LEAVES,
  OAK,
  PANELS,
  PLANKS,
  STONE,
  TILES,
  WALNUT,
  WHITE,
} from './materials';
import { Workshop, outline, type Paint, type Pieces } from './workshop';

/** The board under the model and the foot below it */
const [THICKNESS, FOOT] = [0.36, 0.1];
/** How far the paper around the model can show its shadow */
const PAPER = 5;

export interface Building extends Pieces {
  /** The table under the model, only for its shadow */
  paper: BufferGeometry;
  charts: Charts;
}

/** Everything that never moves */
export function build(): Building {
  const shop = new Workshop();
  const { x0, z0, x1, z1 } = BOARD;
  const table = -THICKNESS - FOOT;
  const paper = shop.ground(x0 - PAPER, z0 - PAPER, x1 + PAPER, z1 + PAPER, table, 8);
  const floor = shop.ground(x0, z0, x1, z1, 0, 36);
  layBoard(shop, floor);
  layFloors(shop, floor);
  plantGarden(shop, floor);
  buildWalls(shop);
  hangDoors(shop);
  hangPictures(shop);
  paintLines(shop, floor);
  FURNITURE.forEach((piece, i) => furnish(shop, piece, i));
  const { charts } = shop;
  return { ...shop.finish(), paper: charts.sheet(paper), charts };
}

const rectangle = (x0: number, z0: number, x1: number, z1: number): [number, number][] => [
  [x0, z0],
  [x0, z1],
  [x1, z1],
  [x1, z0],
];

/** Plywood on a foot that stands back, so that the model seems to float */
function layBoard(shop: Workshop, floor: number): void {
  const { x0, z0, x1, z1 } = BOARD;
  const [x, z, w, d] = [(x0 + x1) / 2, (z0 + z1) / 2, x1 - x0, z1 - z0];
  const plain = { edge: 0, detail: 12 };
  shop.block(WALNUT, [x, -THICKNESS - FOOT, z], [w - 0.9, FOOT, d - 0.9], plain);
  const layers = [BIRCH, OAK, BIRCH, OAK, BIRCH, OAK, BIRCH];
  const height = (THICKNESS - 0.03) / layers.length;
  layers.forEach((paint, i) => {
    shop.block(paint, [x, -THICKNESS + i * height, z], [w, height, d], plain);
  });
  shop.block(WHITE, [x, -0.03, z], [w, 0.0299, d], plain);
  shop.painted(floor, 0, rectangle(x0, z0, x1, z1), FLOOR);
}

function layFloors(shop: Workshop, floor: number): void {
  const lay = (paint: Paint, x0: number, z0: number, x1: number, z1: number) =>
    shop.painted(floor, 0.001, rectangle(x0, z0, x1, z1), paint);
  lay(PANELS, 0, 2.3, 12, 9.4);
  for (const x of DOCTOR_ROOMS) lay(PLANKS, x + 0.04, 0, x + 1.46, 2.3);
  lay(TILES, 12, 0, 15, 4.15);
  lay(TILES, 10.4, 4.15, 15, 9.4);
}

// ---------------------------------------------------------------- garden

function plantGarden(shop: Workshop, floor: number): void {
  const [z0, z1, left, right] = [BUILDING.z1 + 0.3, BOARD.z1 - 0.2, BOARD.x0 + 0.2, BOARD.x1 - 0.2];
  shop.painted(floor, 0.002, rectangle(left, z0, 7, z1), LAWN);
  shop.painted(floor, 0.002, rectangle(9.7, z0, right, z1), GRAVEL);
  shop.painted(floor, 0.002, rectangle(7.2, BUILDING.z1 + 0.1, 9.5, BOARD.z1), STONE);
  const hedge = { edge: 0.05 };
  shop.block(LEAVES, [left + 0.12, 0, (z0 + z1) / 2], [0.24, 0.24, z1 - z0], hedge);
  shop.block(LEAVES, [left / 2 + 3.62, 0, z1 - 0.12], [6.76 - left, 0.24, 0.24], hedge);
  markParking(shop, floor);
  shop.group(10.35, 0, 12.2, 0, () => putSign(shop));
}

function markParking(shop: Workshop, floor: number): void {
  const [x0, x1, z0, z1, wide] = [11.6, 14.4, 10.72, 12.08, 0.05];
  shop.painted(floor, 0.003, rectangle(x0, z0, x1, z0 + wide), WHITE);
  shop.painted(floor, 0.003, rectangle(x0, z1 - wide, x1, z1), WHITE);
  shop.painted(floor, 0.003, rectangle(x0, z0, x0 + wide, z1), WHITE);
}

/** H is for hospital. */
function putSign(shop: Workshop): void {
  shop.block(WHITE, [0, 0, 0], [0.62, 1.3, 0.09]);
  shop.block(CLAY, [-0.12, 0.78, 0.05], [0.075, 0.36, 0.03], { edge: 0.006 });
  shop.block(CLAY, [0.12, 0.78, 0.05], [0.075, 0.36, 0.03], { edge: 0.006 });
  shop.block(CLAY, [0, 0.92, 0.05], [0.17, 0.075, 0.03], { edge: 0 });
}

// ---------------------------------------------------------------- walls

interface Hole {
  from: number;
  to: number;
  bottom: number;
  top: number;
}

const hole = (from: number, to: number, bottom: number, top: number): Hole => ({
  from,
  to,
  bottom,
  top,
});

function buildWalls(shop: Workshop): void {
  for (const { x0, z0, x1, z1, height } of LOW_WALLS) {
    const middle = [(x0 + x1) / 2, 0, (z0 + z1) / 2] as [number, number, number];
    shop.block(WHITE, middle, [x1 - x0, height, z1 - z0], { top: EDGE });
  }
  const slats = Array.from({ length: 13 }, (_, i) =>
    hole(6.62 + i * 0.2, 6.72 + i * 0.2, 0.3, 1.52),
  );
  const [window, slit] = [hole(0.6, 1.6, 0.72, 1.38), hole(2.65, 3, 0.3, 1.52)];
  pierce(shop, LEFT_WALL, [window, slit, ...cross(4.95, 1.02), ...slats]);
  const windows = DOCTOR_ROOMS.map((x) => hole(x + 0.72, x + 1.3, 0.72, 1.38));
  pierce(shop, BACK_WALL, windows);
}

/** The morning sun shines through it and draws a cross on the floor of the waiting room. */
function cross(middle: number, height: number): Hole[] {
  const [half, long, high, thick] = [0.17, 0.5, 0.42, 0.143];
  return [
    hole(middle - long, middle - half, height - thick, height + thick),
    hole(middle - half, middle + half, height - high, height + high),
    hole(middle + half, middle + long, height - thick, height + thick),
  ];
}

/** A tall wall with holes, put together from posts, sills and lintels */
function pierce(shop: Workshop, { x0, z0, x1, z1 }: Wall, holes: Hole[]): void {
  const isAlongX = x1 - x0 > z1 - z0;
  const [start, end] = isAlongX ? [x0, x1] : [z0, z1];
  const build = (from: number, to: number, bottom: number, top: number) => {
    if (to - from < 0.001) return;
    const [middle, length, height] = [(from + to) / 2, to - from, top - bottom];
    const options = { top: top === TALL ? EDGE : WHITE, edge: 0 };
    if (isAlongX)
      shop.block(WHITE, [middle, bottom, (z0 + z1) / 2], [length, height, z1 - z0], options);
    else shop.block(WHITE, [(x0 + x1) / 2, bottom, middle], [x1 - x0, height, length], options);
  };
  let from = start;
  for (const { from: left, to: right, bottom, top } of holes) {
    build(from, left, 0, TALL);
    build(left, right, 0, bottom);
    build(left, right, top, TALL);
    from = right;
  }
  build(from, end, 0, TALL);
}

// ---------------------------------------------------------------- doors and pictures

function hangDoors(shop: Workshop): void {
  // One way in and one way out
  const [left, right, z] = [7.26, 9.44, 9.4];
  for (const x of [left, 8.35, right]) shop.block(WHITE, [x, 0, z], [0.08, 1.16, 0.16]);
  shop.block(WHITE, [8.35, 1.16, z + 0.04], [2.42, 0.05, 0.34]);
  shop.group(left, 0, z + 0.08, -0.18, () => openDoor(shop));
  shop.group(right, 0, z + 0.08, 0.18, () => openDoor(shop));
  // The doctors have doors as low as their walls
  for (const x of DOCTOR_ROOMS) {
    shop.group(x + 0.085, 0, 2.3, 0.1, () => {
      shop.block(BEECH, [0, 0.015, -0.36], [0.032, 0.57, 0.7]);
    });
  }
}

/** A wooden frame without glass */
function openDoor(shop: Workshop): void {
  const [height, depth, fine] = [1.08, 0.86, { edge: 0.006 }];
  for (const z of [0.03, depth - 0.03])
    shop.block(BEECH, [0, 0.02, z], [0.035, height, 0.055], fine);
  for (const y of [0.02, 0.5, height - 0.035]) {
    shop.block(BEECH, [0, y, depth / 2], [0.03, 0.055, depth - 0.1], fine);
  }
}

function hangPictures(shop: Workshop): void {
  const flat = { edge: 0 };
  for (const x of DOCTOR_ROOMS) {
    // An eye chart
    shop.block(CREAM, [x + 0.38, 0.78, 0.01], [0.27, 0.44, 0.02], flat);
    [0.18, 0.135, 0.09, 0.054].forEach((width, i) => {
      shop.block(COAL, [x + 0.38, 1.1 - i * 0.085, 0.022], [width, 0.035, 0.004], flat);
    });
  }
  // The clock of the waiting room
  const lying = { segments: 28, isLying: true };
  shop.group(0, 1.22, 3.62, RIGHT, () => {
    shop.turned(WALNUT, [0, 0, 0], outline('0.17 0, 0.17 0.03, 0.15 0.035, 0 0.03'), lying);
    shop.turned(WHITE, [0, 0, 0.001], outline('0.145 0.03, 0.145 0.034, 0 0.034'), lying);
    shop.block(COAL, [0, 0, 0.038], [0.014, 0.11, 0.004], flat);
    shop.block(COAL, [0.035, -0.007, 0.038], [0.07, 0.014, 0.004], flat);
  });
}

// ---------------------------------------------------------------- furniture

const LOOSE = new Set(['chair', 'table', 'garden-bench']);

function furnish(shop: Workshop, piece: Piece, i: number): void {
  const { kind, x, z, turn } = piece;
  const random = dice(i + 1);
  // Nobody puts down two chairs in exactly the same way
  const crooked = LOOSE.has(kind) ? (random() - 0.5) * 0.12 : 0;
  shop.group(x, 0, z, turn + crooked, () => BUILD[kind](shop, glowOf(piece), random));
}

/** The lamp of the room or the light of the program that a piece belongs to */
function glowOf(piece: Piece): number {
  if (piece.kind === 'cabinet') return serviceGlow(CABINETS.indexOf(piece));
  return lampGlow(roomOf(piece));
}
