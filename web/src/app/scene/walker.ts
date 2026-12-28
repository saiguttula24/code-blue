import type { Point, Spot } from './spots';
import { before, rounded, wayBetween } from './ways';

const STAND_UP = 0.3;
const SIT_DOWN = 0.38;
const TURN_ROUND = 0.2;
/** Seconds until it has reached its full speed */
const START = 0.22;
const RADIUS = 0.15;
const FULL_TURN = Math.PI * 2;

const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));
const smooth = (t: number) => t * t * (3 - 2 * t);
/** How much of the way to a goal is done in this time */
const share = (quickness: number, seconds: number) => 1 - Math.exp(-quickness * seconds);

/** The direction from one point to another, 0 is towards the garden */
export const direction = (from: Point, to: Point) => Math.atan2(to.x - from.x, to.z - from.z);
const shortTurn = (from: number, to: number) =>
  ((((to - from + Math.PI) % FULL_TURN) + FULL_TURN) % FULL_TURN) - Math.PI;

interface Route {
  points: Point[];
  /** How far each point is from the start */
  marks: number[];
  length: number;
  /** Units per second */
  speed: number;
  done: number;
}

function plan(points: Point[], haste: number): Route {
  const smoothed = rounded(points, 0.4);
  const marks = [0];
  smoothed
    .slice(1)
    .forEach((point, i) =>
      marks.push(marks[i] + Math.hypot(point.x - smoothed[i].x, point.z - smoothed[i].z)),
    );
  const length = marks[marks.length - 1];
  const seconds = clamp(0.35 + length / 4.4, 0.4, 2.2) / haste;
  return {
    points: smoothed,
    marks,
    length,
    speed: length / Math.max(0.1, seconds - START),
    done: 0,
  };
}

/** One wooden figure: where it is, where it wants to be, and how a peg gets there. */
export class Walker {
  x = 0;
  y = 0;
  z = 0;
  turn = 0;
  speed = 0;
  /** Bends forward and sideways, in radians */
  bow = 0;
  tilt = 0;
  /** 0 to 1: how much it sits, looks up, and is there at all. Figures are put down and picked up. */
  sit = 0;
  look = 0;
  presence = 0;
  spot: Spot = { x: 0, z: 0, turn: 0 };
  /** Cannot stand still any more */
  isRestless = false;
  /** How far it bends over its work */
  stoop = 0;
  /** Looks there instead of where its spot looks */
  facing?: number;

  private phase: 'waiting' | 'rising' | 'walking' | 'settling' | 'there' = 'there';
  /** Seconds until the phase is over. Walking takes as long as it takes. */
  private left = 0;
  private route: Route = plan([this.spot, this.spot], 1);
  private isWanted = true;
  private awe = { wait: 0, left: 0 };
  /** Time stands still for somebody who looks up */
  private flow = 1;
  private aside = { x: 0, z: 0 };
  private rhythm: number;

  constructor(readonly seed: number) {
    this.rhythm = seed * 1.7;
  }

  get isWalking(): boolean {
    return this.phase !== 'there';
  }

  get isGone(): boolean {
    return !this.isWanted && this.presence <= 0;
  }

  /** Stands or sits there at once, without a way */
  put(spot: Spot): void {
    [this.spot, this.phase, this.speed] = [spot, 'there', 0];
    [this.x, this.z, this.turn] = [spot.x, spot.z, spot.turn];
    this.sit = spot.seat === undefined ? 0 : 1;
  }

  /** wait: seconds before it sets off */
  goTo(spot: Spot, wait = 0, haste = 1): void {
    const from = this.sit > 0 ? before(this.spot) : this;
    this.route = plan(wayBetween({ x: from.x, z: from.z }, before(spot)), haste);
    this.spot = spot;
    // Whoever is on the way already just takes another way
    if (this.phase !== 'walking') this.enter('waiting', wait);
  }

  /** Is there or gone at once, without a hand that puts it down or takes it away */
  appear(isThere: boolean): void {
    [this.isWanted, this.presence] = [isThere, isThere ? 1 : 0];
  }

  /** Somebody takes the figure away, or puts it on the model. */
  pickUp(): void {
    this.isWanted = false;
  }

  putDown(): void {
    this.isWanted = true;
  }

  /** Stops wherever it is and looks up for a moment. */
  lookUp(wait: number, seconds: number): void {
    this.awe = { wait, left: seconds };
  }

  /** Steps aside for others, never far, and comes back. */
  makeWay(x: number, z: number, seconds: number): void {
    const tooFar = Math.max(1, Math.hypot(x, z) / 0.2);
    this.aside.x += (x / tooFar - this.aside.x) * share(9, seconds);
    this.aside.z += (z / tooFar - this.aside.z) * share(9, seconds);
  }

  /** What one sees: with the step aside, and with the twist of a peg that is moved from edge to edge */
  get place(): Point {
    return { x: this.x + this.aside.x, z: this.z + this.aside.z };
  }

  get twist(): number {
    return this.turn + Math.cos(this.rhythm) * Math.min(1, this.pace) * 0.22;
  }

  /** time: seconds since the model lives. viewer: the direction in which the visitor is. */
  step(seconds: number, time: number, viewer: number): void {
    this.presence = clamp(
      this.presence + (this.isWanted ? seconds / 0.28 : -seconds / 0.24),
      Math.min(0, this.presence),
      1,
    );
    const isInAwe = this.marvel(seconds, viewer);
    const flowing = seconds * this.flow;
    this.left -= flowing;
    if (this.phase === 'waiting' && this.left <= 0) {
      this.enter(this.sit > 0 ? 'rising' : 'walking', STAND_UP * this.sit);
    }
    if (this.phase === 'rising') this.rise(flowing);
    else if (this.phase === 'walking') this.walk(flowing);
    else if (this.phase === 'settling') this.settle(flowing);
    else if (!isInAwe) this.idle(seconds, time);
    this.wobble(flowing, time);
  }

  private enter(phase: Walker['phase'], seconds = 0): void {
    [this.phase, this.left] = [phase, seconds];
  }

  private marvel(seconds: number, viewer: number): boolean {
    const isInAwe = this.awe.wait <= 0 && this.awe.left > 0;
    if (this.awe.wait > 0) this.awe.wait -= seconds;
    else this.awe.left -= seconds;
    this.flow += (Number(!isInAwe) - this.flow) * share(11, seconds);
    this.look += (Number(isInAwe) - this.look) * share(7, seconds);
    if (!isInAwe) return false;
    // On a chair one can only turn a little
    const { turn } = this.spot;
    const seated = turn + clamp(shortTurn(turn, viewer), -0.7, 0.7);
    this.face(this.sit > 0 ? seated : viewer, 6, seconds);
    return true;
  }

  private rise(seconds: number): void {
    const [start] = this.route.points;
    this.moveTo(start, seconds);
    this.sit = clamp(this.left / STAND_UP, 0, 1);
    if (this.left <= 0) this.enter('walking');
  }

  private walk(seconds: number): void {
    const { route } = this;
    const brake = Math.sqrt((2 * route.speed * (route.length - route.done)) / START) + 0.15;
    this.speed = Math.min(this.speed + (route.speed / START) * seconds, route.speed, brake);
    route.done = Math.min(route.length, route.done + this.speed * seconds);
    const next = Math.max(
      1,
      route.marks.findIndex((mark) => mark >= route.done),
    );
    const [a, b] = [route.points[next - 1], route.points[next]];
    const part =
      (route.done - route.marks[next - 1]) / (route.marks[next] - route.marks[next - 1] || 1);
    [this.x, this.z, this.sit] = [a.x + (b.x - a.x) * part, a.z + (b.z - a.z) * part, 0];
    if (route.length > 0.02) this.face(direction(a, b), 13, seconds);
    if (route.done < route.length) return;
    this.speed = 0;
    this.enter('settling', this.spot.seat === undefined ? TURN_ROUND : SIT_DOWN);
  }

  private settle(seconds: number): void {
    this.moveTo(this.spot, seconds);
    this.face(this.spot.turn, 16, seconds);
    if (this.spot.seat !== undefined) this.sit = 1 - clamp(this.left / SIT_DOWN, 0, 1);
    if (this.left <= 0) this.enter('there');
  }

  /** Looks around a little. Whoever has waited too long turns this way and that. */
  private idle(seconds: number, time: number): void {
    const glance =
      Math.sin(time * 0.53 + this.seed * 2.1) *
      Math.sin(time * 0.31 + this.seed) *
      (this.sit > 0 ? 0.22 : 0.4);
    const impatience = this.isRestless ? Math.sin(time * 2.3 + this.seed * 3.3) * 0.55 : 0;
    this.face(
      (this.facing ?? this.spot.turn) + glance + impatience,
      this.isRestless || this.facing !== undefined ? 7 : 2.5,
      seconds,
    );
  }

  private get pace(): number {
    return clamp(this.speed / 3, 0, 1.2) * this.flow;
  }

  private wobble(seconds: number, time: number): void {
    const { pace, seed } = this;
    if (pace > 0) this.rhythm += seconds * (11 + this.speed * 1.6);
    const isFidgeting = this.isRestless && this.phase === 'there' && this.flow > 0.9;
    const fidget = isFidgeting
      ? Math.max(0, Math.sin(time * 0.9 + seed * 1.3)) * Math.sin(time * 9 + seed) * 0.085
      : 0;
    const breath = Math.sin(time * 0.8 + seed) * 0.012;
    this.tilt = Math.sin(this.rhythm) * pace * 0.13 + fidget + breath;
    this.bow = pace * 0.1 + this.stoop - this.look * 0.12;
    const onEdge = Math.abs(Math.sin(this.tilt)) * RADIUS * (1 - this.sit);
    this.y =
      onEdge +
      Math.abs(Math.cos(this.rhythm)) * pace * 0.045 +
      smooth(this.sit) * (this.spot.seat ?? 0);
  }

  /** Gets there exactly when the phase is over */
  private moveTo(point: Point, seconds: number): void {
    const part = clamp(seconds / Math.max(seconds, this.left + seconds, 1e-6), 0, 1);
    this.x += (point.x - this.x) * part;
    this.z += (point.z - this.z) * part;
  }

  private face(turn: number, quickness: number, seconds: number): void {
    this.turn += shortTurn(this.turn, turn) * share(quickness, seconds);
  }
}
