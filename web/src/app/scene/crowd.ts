import type { Person } from '../../../../api/src/contract';
import { lookOf, type Look } from './looks';
import { ARRIVE, DOORSTEP, GARDEN, LEAVE, QUEUES, SEATS, SERVED, type Spot } from './spots';
import { Walker } from './walker';

/** When more people than this come or go at the same moment, they are put down where they belong. */
const TOO_MANY = 10;

/** The spot that the hospital gives somebody. Nobody can sit down there by themselves. */
function assigned({ at, state, spot }: Person): Spot | undefined {
  if (at === 'exit') return LEAVE;
  if (at === 'entrance') return DOORSTEP[spot % DOORSTEP.length];
  if (at === 'waiting-room') return undefined;
  if (state === 'served') return SERVED[at][spot % SERVED[at].length];
  return at === 'check-in' || at === 'pharmacy' ? QUEUES[at][spot] : undefined;
}

/** Where somebody can wait inside who has no assigned spot, the best places first */
function seatsFor({ at }: Person): Spot[] {
  if (at === 'lab') return SEATS.lab;
  return at === 'waiting-room' || at === 'doctors' ? SEATS['waiting-room'] : [];
}

const gardenFor = ({ at }: Person): Spot[] =>
  at === 'lab' || at === 'pharmacy' ? GARDEN.right : GARDEN.left;

/**
 * Finds a place for everybody. In a queue people move up. On chairs and in the garden they keep the place they have,
 * because nobody changes chairs each time somebody else is called. Whoever stands takes a chair as soon as one is free.
 */
export function findPlaces(people: Person[], before: ReadonlyMap<number, Spot>): Map<number, Spot> {
  const places = new Map<number, Spot>();
  const taken = new Set<Spot>();
  const give = ({ id }: Person, spot: Spot) => {
    const old = places.get(id);
    if (old) taken.delete(old);
    places.set(id, spot);
    taken.add(spot);
  };
  const firstFree = (spots: Spot[]) => spots.find((spot) => !taken.has(spot));

  const free: Person[] = [];
  for (const person of people) {
    const spot = assigned(person);
    if (spot) give(person, spot);
    else free.push(person);
  }
  for (const person of free) {
    const spot = before.get(person.id);
    if (spot && !taken.has(spot) && (seatsFor(person).includes(spot) || GARDEN.left.includes(spot)))
      give(person, spot);
  }
  for (const person of free.sort((a, b) => a.spot - b.spot)) {
    const has = places.get(person.id);
    if (has?.seat !== undefined) continue;
    const spots = seatsFor(person);
    const isInside = !!has && spots.includes(has);
    const better = firstFree(isInside ? spots.filter(({ seat }) => seat !== undefined) : spots);
    const garden = gardenFor(person);
    const spot = better ?? has ?? firstFree(garden) ?? garden[person.id % garden.length];
    if (spot !== has) give(person, spot);
  }
  return places;
}

interface Guest {
  walker: Walker;
  look: Look;
  isLeaving: boolean;
}

/** All patients of the model, and what a new snapshot means for them */
export class Crowd {
  /** Who has which spot */
  places: ReadonlyMap<number, Spot> = new Map();
  private readonly guests = new Map<number, Guest>();

  constructor(private readonly isStill: boolean) {}

  get figures(): Guest[] {
    return [...this.guests.values()];
  }

  /** isUnseen: nobody watches, so nobody has to walk. */
  show(people: Person[], isUnseen = false): void {
    const places = findPlaces(people, this.places);
    const arrivals = people.filter(({ id }) => !this.guests.has(id));
    const leavers = [...this.guests].filter(([id, { isLeaving }]) => !places.has(id) && !isLeaving);
    const isRush = isUnseen || arrivals.length > TOO_MANY || leavers.length > TOO_MANY;

    for (const [, guest] of leavers) this.sayGoodbye(guest, isRush);
    if (isUnseen || this.isStill) this.forgetLeavers();
    arrivals.forEach(({ id }, i) => this.welcome(id, places.get(id) as Spot, i, isRush));
    this.moveUp(people, places, isUnseen);
    this.places = places;
  }

  step(seconds: number, time: number, viewer: number): void {
    for (const [id, { walker, isLeaving }] of this.guests) {
      walker.step(seconds, time, viewer);
      if (walker.spot === LEAVE && !walker.isWalking && !this.isStill) walker.pickUp();
      if (isLeaving && walker.isGone) this.guests.delete(id);
    }
  }

  private sayGoodbye(guest: Guest, isRush: boolean): void {
    guest.isLeaving = true;
    if (isRush) guest.walker.pickUp();
    else if (guest.walker.spot !== LEAVE) guest.walker.goTo(LEAVE);
  }

  private forgetLeavers(): void {
    for (const [id, { isLeaving }] of this.guests) if (isLeaving) this.guests.delete(id);
  }

  private welcome(id: number, spot: Spot, order: number, isRush: boolean): void {
    const walker = new Walker(id);
    this.guests.set(id, { walker, look: lookOf(id), isLeaving: false });
    if (this.isStill || isRush) {
      walker.put(spot);
      // A hand puts them down one after the other, within a second
      if (this.isStill) walker.appear(true);
      else walker.presence = -((order * 0.13) % 3);
      return;
    }
    const [aside, behind] = [(order % 2) * 0.4, Math.floor(order / 2) * 0.4];
    walker.put({ ...ARRIVE, x: ARRIVE.x + aside, z: ARRIVE.z - behind });
    walker.goTo(spot, 0.15 + order * 0.12);
  }

  /** The first ones set off first, so a queue moves like a real one. */
  private moveUp(people: Person[], places: Map<number, Spot>, isUnseen: boolean): void {
    let movers = 0;
    for (const { id, isLate } of [...people].sort((a, b) => a.spot - b.spot)) {
      const { walker } = this.guests.get(id) as Guest;
      const spot = places.get(id) as Spot;
      walker.isRestless = isLate;
      if (this.isStill || isUnseen) walker.put(spot);
      else if (walker.spot !== spot) walker.goTo(spot, Math.min(0.6, movers++ * 0.045));
    }
  }
}

const NEAR = 0.4;

/** People do not walk through each other: whoever comes too close steps aside a little. */
export function makeRoom(figures: { walker: Walker }[], seconds: number): void {
  const pushes = figures.map(({ walker }) => ({ walker, x: 0, z: 0 }));
  pushes.forEach((a, i) => {
    for (const b of pushes.slice(i + 1)) {
      if (!a.walker.isWalking && !b.walker.isWalking) continue;
      const [dx, dz] = [a.walker.x - b.walker.x, a.walker.z - b.walker.z];
      const distance = Math.hypot(dx, dz);
      if (distance > NEAR) continue;
      const push = ((NEAR - distance) / (distance || 1)) * 0.6;
      [a.x, a.z, b.x, b.z] = [a.x + dx * push, a.z + dz * push, b.x - dx * push, b.z - dz * push];
    }
  });
  for (const { walker, x, z } of pushes) {
    if (walker.sit) walker.makeWay(0, 0, seconds);
    else walker.makeWay(x, z, seconds);
  }
}
