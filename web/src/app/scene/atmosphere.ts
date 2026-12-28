import { Vector2, Vector3 } from 'three';
import type { Place, PlaceView, ServiceView } from '../../../../api/src/contract';
import {
  AMBULANCE_GLOW,
  GLOWS,
  LINES,
  ROOMS,
  SERVICES,
  lineNumber,
  serviceGlow,
  type Point,
} from './floor-plan';
import { RoomLight } from './room-light';

export type Mood = 'calm' | 'alarm' | 'repaired';

/** How much light a room keeps, how fast things happen there, and how much color its line has */
const LEVELS: Record<PlaceView['state'], number> = { fine: 1, slow: 0.72, down: 0 };
const COLORS: Record<PlaceView['state'], number> = { fine: 1, slow: 0.42, down: 0 };
const LIGHTS: Record<ServiceView['state'], [number, number, number]> = {
  running: [0.1, 0.62, 0.2],
  starting: [0.75, 0.42, 0.05],
  crashed: [0.95, 0.07, 0.04],
  stopped: [0.95, 0.07, 0.04],
};
/** When the wave of light has gone this far, it has passed everything */
const BEYOND = 24;
const SPEED: Record<Mood, number> = { calm: 9, alarm: 7, repaired: 9 };
/** The blue light needs nine seconds for one turn. It never flashes. */
const TURN = 0.7;

/** What is left of the light in a room where nothing works */
const DARKEST = 0.48;
/** How bright the place is that somebody points at, and all the others meanwhile */
const [POINTED_AT, OTHERS] = [1.14, 0.76];

const follow = (from: number, to: number, share: number) => from + (to - from) * share;

/** The light of the model: the mood, the lamps of the rooms, the lines on the floor and the small lights of the programs */
export class Atmosphere {
  readonly rooms = new RoomLight();
  readonly uniforms = {
    /** Daylight that the wave has not reached yet, and daylight behind it: 1 is morning, 0 is alarm */
    calm: { value: new Vector2(1, 1) },
    /** Where the wave of light began and how far it is */
    wave: { value: new Vector3(0, 0, BEYOND) },
    toBeacon: { value: new Vector3(0.8, 0.6, 0).normalize() },
    glows: { value: Array.from({ length: GLOWS }, () => new Vector3()) },
    /** For every line: its color up to a border, its color behind it, and the border, 0 at the entrance and 1 at the place */
    lines: { value: Array.from({ length: LINES.length + 1 }, () => new Vector3(1, 1, 1)) },
    roomLight: { value: this.rooms.texture },
    roomLightPlace: { value: this.rooms.place },
  };
  private mood: Mood = 'calm';
  private states = new Map<Place, PlaceView['state']>();
  private trouble: Place | null = null;
  private pointedAt: Place | null = null;
  private readonly levels = ROOMS.map(() => 1);
  /** For every room, and last for everything outside */
  private readonly brightness = [...ROOMS.map(() => 1), 1];

  /** isStill: every change is there at once */
  constructor(private readonly isStill: boolean) {}

  /** 0 in the morning, 1 in the alarm */
  get darkness(): number {
    return 1 - this.uniforms.calm.value.y;
  }

  get isNight(): boolean {
    const { x, y } = this.uniforms.calm.value;
    return Math.min(x, y) < 1;
  }

  levelOf(place: Place): number {
    return LEVELS[this.states.get(place) ?? 'fine'];
  }

  show(places: PlaceView[], services: ServiceView[]): void {
    for (const { place, state } of places) {
      const before = this.states.get(place) ?? 'fine';
      if (state !== before) this.recolor(lineNumber(place), COLORS[before], COLORS[state]);
      this.states.set(place, state);
    }
    this.trouble = worst(places) ?? this.trouble;
    for (const { name, state } of services)
      this.uniforms.glows.value[serviceGlow(SERVICES.indexOf(name))].set(...LIGHTS[state]);
  }

  /** The new light spreads from the place in trouble. */
  setMood(mood: Mood): void {
    if (mood === this.mood) return;
    this.mood = mood;
    const { calm, wave } = this.uniforms;
    const start = middleOf(this.trouble ?? this.pointedAt);
    calm.value.set(calm.value.y, mood === 'alarm' ? 0 : 1);
    wave.value.set(start.x, start.z, 0);
  }

  highlight(place: Place | null): void {
    this.pointedAt = place;
  }

  /** Seconds until the wave of light arrives there */
  arrivalAt({ x, z }: Point): number {
    const { wave } = this.uniforms;
    return (
      Math.max(0, Math.hypot(x - wave.value.x, z - wave.value.y) - wave.value.z) / SPEED[this.mood]
    );
  }

  step(seconds: number, time: number): void {
    const { calm, wave, toBeacon } = this.uniforms;
    wave.value.z = this.isStill
      ? BEYOND
      : Math.min(BEYOND, wave.value.z + seconds * SPEED[this.mood]);
    if (wave.value.z === BEYOND) calm.value.x = calm.value.y;
    const angle = (this.isStill ? 4 : time) * TURN;
    toBeacon.value.set(Math.cos(angle) * 0.8, 0.6, Math.sin(angle) * 0.8);
    this.lightRooms(seconds);
    this.moveBorders(seconds);
    this.glow(angle);
  }

  dispose(): void {
    this.rooms.dispose();
  }

  private lightRooms(seconds: number): void {
    const { pointedAt, levels, brightness } = this;
    const others = pointedAt ? OTHERS : 1;
    const goals = ROOMS.map(({ place }) => this.levelOf(place));
    const bright = [
      ...ROOMS.map(({ place }) => (place === pointedAt ? POINTED_AT : others)),
      others,
    ];
    const isDone = (values: number[], wanted: number[]) =>
      values.every((value, i) => Math.abs(value - wanted[i]) < 0.002);
    if (isDone(levels, goals) && isDone(brightness, bright)) return;
    const share = (quickness: number) => (this.isStill ? 1 : 1 - Math.exp(-quickness * seconds));
    goals.forEach((goal, i) => (levels[i] = follow(levels[i], goal, share(4))));
    bright.forEach((goal, i) => (brightness[i] = follow(brightness[i], goal, share(9))));
    this.rooms.show(
      levels.map((level, i) => (DARKEST + (1 - DARKEST) * level) * brightness[i]),
      levels,
      brightness[ROOMS.length],
    );
  }

  /** A line loses its color from its end on, and gets it back from the entrance. */
  private recolor(line: number, before: number, after: number): void {
    if (!line) return;
    this.uniforms.lines.value[line].set(
      Math.max(before, after),
      Math.min(before, after),
      after < before ? 1 : 0,
    );
    this.borders.set(line, after < before ? 0 : 1);
  }

  /** Lines whose color is changing, and where the border goes */
  private readonly borders = new Map<number, 0 | 1>();

  private moveBorders(seconds: number): void {
    for (const [line, goal] of this.borders) {
      const state = this.uniforms.lines.value[line];
      const step = this.isStill ? 1 : seconds * 1.1;
      state.z = goal ? Math.min(1, state.z + step) : Math.max(0, state.z - step);
      if (state.z === goal) this.borders.delete(line);
    }
  }

  private glow(angle: number): void {
    const { glows } = this.uniforms;
    const { darkness } = this;
    this.levels.forEach((level, i) =>
      glows.value[i + 1].set(1, 0.72, 0.4).multiplyScalar(level * (0.1 + 0.9 * darkness)),
    );
    glows.value[AMBULANCE_GLOW].set(0.05, 0.2, 0.9).multiplyScalar(
      darkness * (0.5 + 0.5 * Math.sin(angle * 2)),
    );
  }
}

/** The room where the programs run explains more than the places that suffer from it. */
function worst(places: PlaceView[]): Place | undefined {
  const bad = places.filter(({ state }) => state !== 'fine');
  return (
    bad.find(({ place }) => place === 'server-room') ??
    bad.find(({ state }) => state === 'down') ??
    bad[0]
  )?.place;
}

function middleOf(place: Place | null): Point {
  const room = ROOMS.find((candidate) => candidate.place === place);
  return room ? { x: (room.x0 + room.x1) / 2, z: (room.z0 + room.z1) / 2 } : { x: 7, z: 5 };
}
