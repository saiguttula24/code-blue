import {
  ARRIVE,
  DOORSTEP,
  GARDEN,
  LEAVE,
  POSTS,
  QUEUES,
  REPAIRS,
  SEATS,
  SERVED,
  type Spot,
} from './spots';
import { before, isFree, rounded, wayBetween } from './ways';

const SPOTS: Spot[] = [
  ARRIVE,
  LEAVE,
  ...DOORSTEP,
  ...GARDEN.left,
  ...[SERVED, QUEUES, SEATS, REPAIRS].flatMap((spots) => Object.values(spots).flat()),
  ...POSTS.flatMap(({ rest, care }) => [rest, ...care.map(({ spot }) => spot)]),
];

const wallsOn = (way: { x: number; z: number }[]) =>
  way.slice(1).filter((point, i) => !isFree(way[i], point, 0.05)).length;

describe('the ways through the hospital', () => {
  it('lead from the garden to every spot and back, never through a wall or a chair', () => {
    const blocked = SPOTS.filter(
      (spot) =>
        wallsOn(wayBetween(ARRIVE, before(spot))) + wallsOn(wayBetween(before(spot), LEAVE)) > 0,
    );
    expect(blocked).toEqual([]);
  });

  it('lead from every place where people are served to every place where they can wait', () => {
    const waiting = [...Object.values(QUEUES).flat(), ...Object.values(SEATS).flat()];
    for (const from of Object.values(SERVED).flat()) {
      for (const to of waiting) expect(wallsOn(wayBetween(before(from), before(to)))).toBe(0);
    }
  });

  it('go straight when nothing is between', () => {
    const [from, to] = [
      { x: 7.7, z: 4.7 },
      { x: 8.8, z: 4.9 },
    ];
    expect(wayBetween(from, to)).toEqual([from, to]);
  });

  it('begin and end exactly where they should, also with round corners', () => {
    const way = rounded(wayBetween(ARRIVE, SERVED['check-in'][0]), 0.4);
    expect(way[0]).toMatchObject({ x: ARRIVE.x, z: ARRIVE.z });
    expect(way.at(-1)).toMatchObject({ x: SERVED['check-in'][0].x, z: SERVED['check-in'][0].z });
  });

  it('help somebody out who was pushed into a corner', () => {
    const insideTheWall = { x: 10.4, z: 7 };
    expect(wayBetween(insideTheWall, LEAVE).length).toBeGreaterThan(1);
  });
});
