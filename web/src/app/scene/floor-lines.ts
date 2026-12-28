import { LINE_COLORS } from './colors';
import { LINES, lineNumber, type FloorLine, type Point } from './floor-plan';
import { rounded } from './ways';
import type { Workshop } from './workshop';

const WIDTH = 0.1;
const DOT = 0.11;
const HEIGHT = 0.004;

type Corner = [x: number, z: number];

/** The colored lines that lead from the entrance to every place, as in real hospitals */
export function paintLines(shop: Workshop, floor: number): void {
  for (const line of LINES) {
    shop.line = lineNumber(line.place);
    paintLine(shop, floor, line);
    shop.line = 0;
  }
}

function paintLine(shop: Workshop, floor: number, { place, points, from }: FloorLine): void {
  const paint = { color: LINE_COLORS[place], grain: 0 };
  const way = rounded(points, 0.24);
  const marks = [0];
  for (let i = 1; i < way.length; i++) marks.push(marks[i - 1] + distance(way[i - 1], way[i]));
  const total = marks[marks.length - 1];
  // How far it is from the entrance, 0 to 1: the color runs out and comes back along the line
  const share = (i: number) => from + (1 - from) * (marks[i] / total);

  const edges = way.map((_, i) => edgesAt(way, i));
  for (let i = 1; i < way.length; i++) {
    const [[left, right], [nextLeft, nextRight]] = [edges[i - 1], edges[i]];
    const along = (corner: number) => share(corner < 2 ? i - 1 : i);
    shop.painted(floor, HEIGHT, [left, right, nextRight, nextLeft], paint, along);
  }
  shop.painted(floor, HEIGHT + 0.001, dot(way[way.length - 1]), paint, () => 1);
}

const distance = (a: Point, b: Point) => Math.hypot(b.x - a.x, b.z - a.z);

/** The left and the right edge of the line at one of its points */
function edgesAt(way: Point[], i: number): [Corner, Corner] {
  const [before, after] = [way[Math.max(0, i - 1)], way[Math.min(way.length - 1, i + 1)]];
  const half = WIDTH / 2 / distance(before, after);
  const [dx, dz] = [(after.z - before.z) * half, (before.x - after.x) * half];
  const { x, z } = way[i];
  return [
    [x + dx, z + dz],
    [x - dx, z - dz],
  ];
}

function dot({ x, z }: Point): Corner[] {
  return Array.from({ length: 16 }, (_, i) => {
    const angle = (i / 8) * Math.PI;
    return [x + Math.sin(angle) * DOT, z + Math.cos(angle) * DOT];
  });
}
