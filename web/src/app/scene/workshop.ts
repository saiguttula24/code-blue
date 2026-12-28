import { BufferAttribute, BufferGeometry } from 'three';
import { Charts, SQUARE, type Vector } from './charts';
import { Numbers } from './numbers';

/** What is cut into a surface */
export enum Cut {
  None,
  Panels,
  Tiles,
  Planks,
  Plywood,
  Felt,
}

/** Paint or raw wood. grain: how clearly one sees the fibres, 0 to 1. */
export interface Paint {
  color: string;
  grain: number;
  cut?: Cut;
}

interface BlockOptions {
  /** The cut edge on top shows another material */
  top?: Paint;
  /** How much of the edges is broken */
  edge?: number;
  /** Texels per unit for the light that is painted onto it */
  detail?: number;
}

/** [radius, height] from bottom to top */
export type Profile = [number, number][];

/** A profile as text: 'radius height, radius height' */
export const outline = (text: string): Profile =>
  text.split(', ').map((pair) => pair.split(' ').map(Number) as [number, number]);

interface TurnedOptions {
  segments?: number;
  /** Lying pieces, like wheels, have their axis along z */
  isLying?: boolean;
}

export interface Pieces {
  /** What one sees */
  model: BufferGeometry;
  /** What throws shadows */
  shade: BufferGeometry;
}

interface Corner {
  at: Vector;
  normal: Vector;
  isSeen: boolean;
  chart: number;
  /** Where it lies on its chart, 0 to 1 */
  s: number;
  t: number;
}

const NO_CHART = -1;
/** The camera stands between these two directions. What looks away from both is never seen. */
const VIEWS = [0.3, 1.6];
const FULL_TURN = Math.PI * 2;
const SHADE_SEGMENTS = 10;
const BOX_SIDES = [
  0, 1, 3, 0, 3, 2, 4, 6, 7, 4, 7, 5, 0, 4, 5, 0, 5, 1, 2, 3, 7, 2, 7, 6, 0, 2, 6, 0, 6, 4, 1, 5, 7,
  1, 7, 3,
];

const canBeSeen = ([x, y, z]: Vector) =>
  y > 0.1 || VIEWS.some((view) => x * Math.sin(view) + z * Math.cos(view) > 0.01);
const distance = (a: Vector, b: Vector) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const floats = () => new Numbers(new Float32Array(1 << 12));
const bytes = () => new Numbers(new Uint8Array(1 << 12));
const whole = () => new Numbers(new Uint32Array(1 << 12));

/** Cuts, turns and paints the pieces of the model. */
export class Workshop {
  /** Which small light and which line on the floor the next pieces are part of, 0 for none */
  glow = 0;
  line = 0;
  readonly charts = new Charts();

  private readonly positions = floats();
  private readonly normals = new Numbers(new Int8Array(1 << 12));
  private readonly paints = bytes();
  private readonly fibres = floats();
  private readonly parts = bytes();
  private readonly spots = floats();
  private readonly indices = whole();
  private readonly shadePositions = floats();
  private readonly shadeIndices = whole();
  private readonly colors = new Map<string, number>();
  /** Where the triangles of each piece begin, and how near it is to the camera */
  private readonly pieces: { first: number; nearness: number }[] = [];
  private origin = { x: 0, y: 0, z: 0, turn: 0, sin: 0, cos: 1 };

  /** isStill: the light of pieces that never move is worked out once, and only the sides that one can see are built. */
  constructor(private readonly isStill = true) {}

  /** Everything that is built inside stands at this place and is turned with it. */
  group(x: number, y: number, z: number, turn: number, build: () => void): void {
    const before = this.origin;
    const [ox, oy, oz] = this.world(x, y, z);
    const sum = before.turn + turn;
    this.origin = { x: ox, y: oy, z: oz, turn: sum, sin: Math.sin(sum), cos: Math.cos(sum) };
    build();
    this.origin = before;
  }

  /** at: the middle of its footprint, and its underside. Then width, height and depth. */
  block(
    paint: Paint,
    [x, y, z]: Vector,
    [w, h, d]: Vector,
    { top = paint, edge = 0.014, detail = 24 }: BlockOptions = {},
  ): void {
    const e = Math.min(edge, w / 3, h / 3, d / 3);
    const [x0, x1, y0, y1, z0, z1] = [x - w / 2, x + w / 2, y, y + h, z - d / 2, z + d / 2];
    this.begin(x, y1, z);
    this.shadeBlock(x0, x1, y0, y1, z0, z1);

    const [wide, deep, high] = [w - 2 * e, d - 2 * e, h - e];
    const lid = this.face([x0 + e, y1, z0 + e], [0, 0, deep], [wide, 0, 0], [0, 1, 0], top, detail);
    const front = this.face([x0 + e, y0, z1], [wide, 0, 0], [0, high, 0], [0, 0, 1], paint, detail);
    const right = this.face(
      [x1, y0, z1 - e],
      [0, 0, -deep],
      [0, high, 0],
      [1, 0, 0],
      paint,
      detail,
    );
    const back = this.face(
      [x1 - e, y0, z0],
      [-wide, 0, 0],
      [0, high, 0],
      [0, 0, -1],
      paint,
      detail,
    );
    const left = this.face([x0, y0, z0 + e], [0, 0, deep], [0, high, 0], [-1, 0, 0], paint, detail);
    if (!e) return;

    // The normals of a broken edge turn from one face to the next, so it catches the light like a rounded one
    const rim = [
      [lid[1], lid[3], front],
      [lid[3], lid[2], right],
      [lid[2], lid[0], back],
      [lid[0], lid[1], left],
    ] as const;
    rim.forEach(([from, to, side], i) => {
      const next = rim[(i + 1) % 4][2];
      this.join(top, [from, side[2], side[3], to]);
      this.join(top, [to, side[3], next[2]]);
      this.join(paint, [side[1], next[0], next[2], side[3]]);
    });
  }

  /** Turned on a lathe. Its light is worked out while it is drawn. */
  turned(
    paint: Paint,
    [x, y, z]: Vector,
    profile: Profile,
    { segments = 14, isLying = false }: TurnedOptions = {},
  ): void {
    this.begin(x, y + profile[profile.length - 1][1], z);
    const lay = (r: number, h: number, sin: number, cos: number): Vector =>
      isLying ? [-sin * r, cos * r, h] : [sin * r, h, cos * r];
    const at = (r: number, h: number, sin: number, cos: number) => {
      const [px, py, pz] = lay(r, h, sin, cos);
      return this.world(x + px, y + py, z + pz);
    };
    const slopes = slopesOf(profile);
    for (let i = 0; i < slopes.length; i++) {
      const first = this.positions.length / 3;
      for (const [[r, h], [out, up]] of [
        [profile[i], smooth(slopes[i], slopes[i - 1])],
        [profile[i + 1], smooth(slopes[i], slopes[i + 1])],
      ]) {
        for (let k = 0; k <= segments; k++) {
          const angle = (k / segments) * FULL_TURN;
          const [sin, cos] = [Math.sin(angle), Math.cos(angle)];
          this.vertex(
            at(r, h, sin, cos),
            this.direction(...lay(out, up, sin, cos)),
            paint,
            h * 0.3,
            angle * 0.1,
            NO_CHART,
            0,
            0,
          );
        }
      }
      for (let k = 0; k < segments; k++)
        this.square(first + k, first + k + 1, first + k + segments + 2, first + k + segments + 1);
    }

    const first = this.shadePositions.length / 3;
    for (const [r, h] of profile) {
      for (let k = 0; k < SHADE_SEGMENTS; k++) {
        const angle = (k / SHADE_SEGMENTS) * FULL_TURN;
        this.shadePositions.add(...at(r, h, Math.sin(angle), Math.cos(angle)));
      }
    }
    for (let i = 0; i < (profile.length - 1) * SHADE_SEGMENTS; i++) {
      const [a, b] = [first + i, first + i - (i % SHADE_SEGMENTS) + ((i + 1) % SHADE_SEGMENTS)];
      this.shadeIndices.add(a, b, b + SHADE_SEGMENTS);
      this.shadeIndices.add(a, b + SHADE_SEGMENTS, a + SHADE_SEGMENTS);
    }
  }

  /** A large surface on which flat things lie: they all share its light. */
  ground(x0: number, z0: number, x1: number, z1: number, y: number, detail: number): number {
    return this.charts.add([x0, y, z0], [x1 - x0, 0, 0], [0, 0, z1 - z0], [0, 1, 0], detail);
  }

  /** Painted onto a ground: the corners seen from above, counter-clockwise, and convex. along: for lines, how far each corner is on its way. */
  painted(
    ground: number,
    y: number,
    corners: [number, number][],
    paint: Paint,
    along?: (corner: number) => number,
  ): void {
    // Everything stands on the ground, so the ground comes last
    this.pieces.push({ first: this.indices.length, nearness: y - 1000 });
    const first = this.positions.length / 3;
    corners.forEach(([x, z], i) => {
      const [s, t] = this.charts.spotOn(ground, x, z);
      this.vertex([x, y, z], [0, 1, 0], paint, along ? along(i) : x * 0.25, z, ground, s, t);
    });
    for (let i = 2; i < corners.length; i++) this.indices.add(first, first + i - 1, first + i);
  }

  finish(): Pieces {
    this.charts.pack();
    const lights = floats();
    const { list } = this.spots;
    for (let i = 0; i < list.length; i += 3) {
      if (list[i] === NO_CHART) lights.add(-1, -1);
      else lights.add(...this.charts.placeOf(list[i], list[i + 1], list[i + 2]));
    }
    return {
      model: new BufferGeometry()
        .setAttribute('position', this.positions.attribute(3))
        .setAttribute('normal', this.normals.attribute(4, { isShare: true }))
        .setAttribute('paint', this.paints.attribute(4, { isShare: true }))
        .setAttribute('fibre', this.fibres.attribute(2))
        .setAttribute('part', this.parts.attribute(4, { isWhole: true }))
        .setAttribute('light', lights.attribute(2))
        .setIndex(new BufferAttribute(this.nearFirst(), 1)),
      shade: new BufferGeometry()
        .setAttribute('position', this.shadePositions.attribute(3))
        .setIndex(new BufferAttribute(this.shadeIndices.list, 1)),
    };
  }

  private begin(x: number, y: number, z: number): void {
    const [wx, wy, wz] = this.world(x, y, z);
    this.pieces.push({ first: this.indices.length, nearness: wx + wz + wy });
  }

  /** The graphics card skips what is hidden behind something that is drawn already. */
  private nearFirst(): Uint32Array {
    const { list } = this.indices;
    const sorted = new Uint32Array(list.length);
    const parts = this.pieces.map(({ first, nearness }, i) => ({
      nearness,
      triangles: list.subarray(first, this.pieces[i + 1]?.first),
    }));
    let done = 0;
    for (const { triangles } of parts.sort((a, b) => b.nearness - a.nearness)) {
      sorted.set(triangles, done);
      done += triangles.length;
    }
    return sorted;
  }

  private world(x: number, y: number, z: number): Vector {
    const { origin } = this;
    return [
      origin.x + x * origin.cos + z * origin.sin,
      origin.y + y,
      origin.z + z * origin.cos - x * origin.sin,
    ];
  }

  private direction(x: number, y: number, z: number): Vector {
    const { sin, cos } = this.origin;
    return [x * cos + z * sin, y, z * cos - x * sin];
  }

  /** Corners: at the start, along the first edge, along the second edge, opposite of the start */
  private face(
    start: Vector,
    across: Vector,
    along: Vector,
    normal: Vector,
    paint: Paint,
    detail: number,
  ): Corner[] {
    const n = this.direction(...normal);
    const [c, a, b] = [this.world(...start), this.direction(...across), this.direction(...along)];
    const isSeen = !this.isStill || canBeSeen(n);
    const chart = isSeen && this.isStill ? this.charts.add(c, a, b, n, detail) : NO_CHART;
    const corners = SQUARE.map(([s, t]): Corner => ({
      at: [c[0] + a[0] * s + b[0] * t, c[1] + a[1] * s + b[1] * t, c[2] + a[2] * s + b[2] * t],
      normal: n,
      isSeen,
      chart,
      s,
      t,
    }));
    if (!isSeen) return corners;

    const first = this.positions.length / 3;
    const [wide, high] = [Math.hypot(...across), Math.hypot(...along)];
    for (const { at, s, t } of corners) {
      // The fibres run along the longer side
      if (wide >= high) this.vertex(at, n, paint, s * wide * 0.25, t * high, chart, s, t);
      else this.vertex(at, n, paint, t * high * 0.25, s * wide, chart, s, t);
    }
    this.square(first, first + 1, first + 3, first + 2);
    return corners;
  }

  /** Closes the gap between the corners of neighboring faces, in the light of the first one that is seen */
  private join(paint: Paint, corners: Corner[]): void {
    const lit = corners.find(({ isSeen }) => isSeen);
    if (!lit) return;
    const first = this.positions.length / 3;
    const known = corners.filter(({ chart }) => chart === lit.chart);
    for (const corner of corners) {
      const { s, t } = known.reduce((best, other) =>
        distance(other.at, corner.at) < distance(best.at, corner.at) ? other : best,
      );
      this.vertex(corner.at, corner.normal, paint, 0, 0.017, lit.chart, s, t);
    }
    if (corners.length === 3) this.indices.add(first, first + 1, first + 2);
    else this.square(first, first + 1, first + 2, first + 3);
  }

  private vertex(
    at: Vector,
    normal: Vector,
    paint: Paint,
    along: number,
    across: number,
    chart: number,
    s: number,
    t: number,
  ): void {
    const color = this.colorOf(paint);
    this.positions.add(at[0], at[1], at[2]);
    this.normals.add(
      Math.round(normal[0] * 127),
      Math.round(normal[1] * 127),
      Math.round(normal[2] * 127),
      0,
    );
    this.paints.add(color >> 16, (color >> 8) & 255, color & 255, paint.grain * 255);
    this.fibres.add(along, across);
    // The last number shifts the fibres, so that no two pieces look the same
    this.parts.add(this.glow, this.line, paint.cut ?? Cut.None, this.pieces.length % 256);
    this.spots.add(chart, s, t);
  }

  private colorOf({ color }: Paint): number {
    const known = this.colors.get(color);
    if (known !== undefined) return known;
    const value = parseInt(color.slice(1), 16);
    this.colors.set(color, value);
    return value;
  }

  private square(a: number, b: number, c: number, d: number): void {
    this.indices.add(a, b, c);
    this.indices.add(a, c, d);
  }

  private shadeBlock(x0: number, x1: number, y0: number, y1: number, z0: number, z1: number): void {
    const first = this.shadePositions.length / 3;
    for (const y of [y0, y1])
      for (const z of [z0, z1])
        for (const x of [x0, x1]) this.shadePositions.add(...this.world(x, y, z));
    for (let i = 0; i < BOX_SIDES.length; i += 3)
      this.shadeIndices.add(
        first + BOX_SIDES[i],
        first + BOX_SIDES[i + 1],
        first + BOX_SIDES[i + 2],
      );
  }
}

/** For every part of a profile, the direction in which its surface looks: out and up */
function slopesOf(profile: Profile): Profile {
  return profile.slice(1).map(([r, h], i) => {
    const [dr, dh] = [r - profile[i][0], h - profile[i][1]];
    const length = Math.hypot(dr, dh) || 1;
    return [dh / length, -dr / length];
  });
}

/** Neighboring surfaces with nearly the same direction look like one round surface. */
function smooth(slope: [number, number], neighbor: [number, number] | undefined): [number, number] {
  if (!neighbor || slope[0] * neighbor[0] + slope[1] * neighbor[1] < 0.6) return slope;
  const [out, up] = [slope[0] + neighbor[0], slope[1] + neighbor[1]];
  const length = Math.hypot(out, up);
  return [out / length, up / length];
}
