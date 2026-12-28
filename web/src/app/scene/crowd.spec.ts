import type { Person } from '../../../../api/src/contract';
import { Crowd, findPlaces } from './crowd';
import { ARRIVE, LEAVE, QUEUES, SERVED, type Spot } from './spots';

const waiting = (at: Person['at'], count: number, first = 1): Person[] =>
  Array.from({ length: count }, (_, spot) => ({
    id: first + spot,
    at,
    state: 'waiting',
    spot,
    isLate: false,
  }));
const served = (at: Person['at'], count: number, first = 1): Person[] =>
  waiting(at, count, first).map((person) => ({ ...person, state: 'served' }));
/** The first one is gone, and everybody has a smaller number. */
const movedUp = (people: Person[]): Person[] =>
  people.slice(1).map((person) => ({ ...person, spot: person.spot - 1 }));

const nobody = new Map<number, Spot>();

describe('finding places', () => {
  it('gives everybody a place of their own, wherever 64 people get stuck', () => {
    for (const at of ['check-in', 'waiting-room', 'lab', 'pharmacy'] as const) {
      const desk = at === 'waiting-room' ? 'doctors' : at;
      const inside = SERVED[desk].length;
      const places = findPlaces(
        [...served(desk, inside), ...waiting(at, 64 - inside, 100)],
        nobody,
      );
      expect(new Set(places.values()).size).toBe(64);
    }
  });

  it('lets a queue move up', () => {
    const line = waiting('check-in', 5);
    const before = findPlaces(line, nobody);
    const after = findPlaces(movedUp(line), before);
    expect(after.get(2)).toBe(before.get(1));
    expect(after.get(5)).toBe(QUEUES['check-in'][3]);
  });

  it('lets people keep their chairs when somebody else is called', () => {
    const seated = waiting('waiting-room', 12);
    const before = findPlaces(seated, nobody);
    const after = findPlaces(movedUp(seated), before);
    for (const [id, spot] of after) expect(spot).toBe(before.get(id));
  });

  it('gives a free chair to the one who has waited longest', () => {
    const many = waiting('waiting-room', 30);
    const before = findPlaces(many, nobody);
    const standing = many.filter(({ id }) => before.get(id)?.seat === undefined);
    const gone = many.find(({ id }) => before.get(id)?.seat !== undefined) as Person;
    const after = findPlaces(
      many.filter((person) => person !== gone),
      before,
    );
    expect(after.get(standing[0].id)).toBe(before.get(gone.id));
    expect(after.get(standing[1].id)).toBe(before.get(standing[1].id));
  });

  it('sends people to the garden only when the place is full', () => {
    const isOutside = ({ z }: Spot) => z > 9.5;
    const places = findPlaces(waiting('lab', 30), nobody);
    const outside = [...places].filter(([, spot]) => isOutside(spot)).map(([id]) => id);
    expect(outside.length).toBeGreaterThan(0);
    expect(Math.min(...outside)).toBe(31 - outside.length);
  });
});

describe('the crowd', () => {
  const settle = (crowd: Crowd, seconds: number) => {
    for (let time = 0; time < seconds; time += 1 / 60) crowd.step(1 / 60, time, 0);
  };
  const walkerOf = (crowd: Crowd, id: number) =>
    crowd.figures.find(({ walker }) => walker.seed === id)?.walker;

  function openedWith(people: Person[], isStill = false): Crowd {
    const crowd = new Crowd(isStill);
    crowd.show(people, true);
    settle(crowd, 2);
    return crowd;
  }

  it('is where it belongs from the first snapshot on', () => {
    const { x, z } = walkerOf(openedWith(served('doctors', 1)), 1)!;
    expect({ x, z }).toEqual({ x: SERVED.doctors[0].x, z: SERVED.doctors[0].z });
  });

  it('comes in through the garden and walks to its place within two and a half seconds', () => {
    const crowd = openedWith([]);
    crowd.show(waiting('check-in', 1));
    const walker = walkerOf(crowd, 1)!;
    expect(walker.z).toBeCloseTo(ARRIVE.z);
    settle(crowd, 2.5);
    expect(walker.isWalking).toBe(false);
    expect(walker.x).toBeCloseTo(QUEUES['check-in'][0].x, 5);
  });

  it('sits down on a chair and stands up to go on', () => {
    const crowd = openedWith([]);
    crowd.show(waiting('waiting-room', 1));
    settle(crowd, 4);
    expect(walkerOf(crowd, 1)!.sit).toBe(1);
    crowd.show(served('pharmacy', 1));
    settle(crowd, 3);
    expect(walkerOf(crowd, 1)!.sit).toBe(0);
  });

  it('goes home through the garden when the hospital does not know somebody any more', () => {
    const crowd = openedWith(served('pharmacy', 2));
    crowd.show(served('pharmacy', 1));
    settle(crowd, 1);
    expect(walkerOf(crowd, 2)!.spot).toBe(LEAVE);
    settle(crowd, 3);
    expect(walkerOf(crowd, 2)).toBeUndefined();
  });

  it('does not run around when very many come at once: they are put where they belong', () => {
    const crowd = openedWith(served('doctors', 2));
    crowd.show(waiting('waiting-room', 40, 100));
    const newcomers = crowd.figures.filter(({ walker }) => walker.seed >= 100);
    expect(newcomers).toHaveLength(40);
    expect(newcomers.some(({ walker }) => walker.isWalking)).toBe(false);
  });

  it('is in place already when somebody looks again after a while', () => {
    const crowd = openedWith(waiting('waiting-room', 8));
    crowd.show(served('doctors', 8));
    settle(crowd, 0.5);
    expect(crowd.figures.some(({ walker }) => walker.isWalking)).toBe(true);
    crowd.show(served('doctors', 8), true);
    expect(crowd.figures.some(({ walker }) => walker.isWalking)).toBe(false);
    expect(walkerOf(crowd, 8)!.sit).toBe(1);
  });

  it('never walks for people who want less motion', () => {
    const crowd = openedWith(waiting('check-in', 3), true);
    crowd.show(served('check-in', 3));
    crowd.show(served('check-in', 3));
    expect(crowd.figures.every(({ walker }) => !walker.isWalking && walker.presence === 1)).toBe(
      true,
    );
    expect(walkerOf(crowd, 3)!.x).toBe(SERVED['check-in'][2].x);
  });
});
