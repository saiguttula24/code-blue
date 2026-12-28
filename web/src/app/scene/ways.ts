import { CROSSINGS, OBSTACLES, type Box, type Point } from './floor-plan';
import type { Spot } from './spots';

/** Half the width of a person, with a little air */
const BODY = 0.13;
const STEP = 0.42;

const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.z - b.z);

/** Does the straight line from a to b touch the box, or come closer than `air`? */
function crosses(a: Point, b: Point, box: Box, air: number): boolean {
  const [moveX, moveZ] = [b.x - a.x || 1e-9, b.z - a.z || 1e-9];
  const x0 = (box.x0 - air - a.x) / moveX;
  const x1 = (box.x1 + air - a.x) / moveX;
  const z0 = (box.z0 - air - a.z) / moveZ;
  const z1 = (box.z1 + air - a.z) / moveZ;
  const enter = Math.max(0, Math.min(x0, x1), Math.min(z0, z1));
  const leave = Math.min(1, Math.max(x0, x1), Math.max(z0, z1));
  return enter < leave;
}

export function isFree(a: Point, b: Point, air = BODY): boolean {
  for (const box of OBSTACLES) if (crosses(a, b, box, air)) return false;
  return true;
}

/** next[i][j]: the crossing after i on the shortest way from i to j */
const { lengths, next } = connect(CROSSINGS);

function connect(crossings: Point[]): { lengths: number[][]; next: number[][] } {
  const lengths = crossings.map((_, i) => crossings.map((_, j) => (i === j ? 0 : Infinity)));
  const next = crossings.map(() => crossings.map((_, j) => j));
  crossings.forEach((a, i) => {
    for (let j = 0; j < i; j++)
      if (isFree(a, crossings[j])) lengths[i][j] = lengths[j][i] = distance(a, crossings[j]);
  });
  for (let k = 0; k < crossings.length; k++) {
    for (let i = 0; i < crossings.length; i++) {
      for (let j = 0; j < crossings.length; j++) {
        const length = lengths[i][k] + lengths[k][j];
        if (length < lengths[i][j]) [lengths[i][j], next[i][j]] = [length, next[i][k]];
      }
    }
  }
  return { lengths, next };
}

/** Where somebody stands before they sit down. Whoever stands is there already. */
export function before(spot: Spot): Point {
  if (spot.seat === undefined) return spot;
  return { x: spot.x + Math.sin(spot.turn) * STEP, z: spot.z + Math.cos(spot.turn) * STEP };
}

function reachable(from: Point): number[] {
  const all = CROSSINGS.map((_, i) => i);
  const free = all.filter((i) => isFree(from, CROSSINGS[i]));
  if (free.length) return free;
  // Somebody was pushed into a corner: the nearest crossing helps
  return [
    all.reduce((best, i) =>
      distance(from, CROSSINGS[i]) < distance(from, CROSSINGS[best]) ? i : best,
    ),
  ];
}

/** The shortest way between two points, around walls and furniture. It starts and ends with these points. */
export function wayBetween(from: Point, to: Point): Point[] {
  if (isFree(from, to)) return [from, to];
  let best = { length: Infinity, start: 0, end: 0 };
  const ends = reachable(to);
  for (const start of reachable(from)) {
    for (const end of ends) {
      const length =
        distance(from, CROSSINGS[start]) + lengths[start][end] + distance(CROSSINGS[end], to);
      if (length < best.length) best = { length, start, end };
    }
  }
  const way = [from, CROSSINGS[best.start]];
  for (let i = best.start; i !== best.end;) {
    i = next[i][best.end];
    way.push(CROSSINGS[i]);
  }
  return [...way, to];
}

/** Cuts the corners of a way round. */
export function rounded(points: Point[], radius: number, steps = 6): Point[] {
  return points.flatMap((point, i) => {
    const [previous, following] = [points[i - 1], points[i + 1]];
    if (!previous || !following) return [point];
    const towards = (other: Point) => {
      const length = distance(point, other) || 1;
      const share = Math.min(radius, length / 2) / length;
      return { x: point.x + (other.x - point.x) * share, z: point.z + (other.z - point.z) * share };
    };
    const [a, b] = [towards(previous), towards(following)];
    return Array.from({ length: steps + 1 }, (_, k) => {
      const t = k / steps;
      const curve = (start: number, corner: number, end: number) =>
        (1 - t) ** 2 * start + 2 * t * (1 - t) * corner + t * t * end;
      return { x: curve(a.x, point.x, b.x), z: curve(a.z, point.z, b.z) };
    });
  });
}
