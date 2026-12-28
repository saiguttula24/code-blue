import { BufferAttribute, InstancedBufferGeometry } from 'three';
import { HEAD } from './looks';
import { outline, type Profile } from './workshop';

/** The numbers of the shader for the arms: cloth, hand, metal and light */
const [SLEEVE, HAND, METAL, LIGHT] = [0, 1, 2, 3];
const NECK = 0.704;

const arc = (radius: number, middle: number, from: number, rings: number): Profile =>
  Array.from({ length: rings }, (_, i) => {
    const angle = from + (i / (rings - 1)) * (Math.PI - from);
    return [Math.sin(angle) * radius, middle - Math.cos(angle) * radius];
  });

/** From the foot to the head, with enough rings below the hip to sit down */
const BODY: Profile = [
  ...outline('0 0, 0.13 0, 0.13 0, 0.147 0.015, 0.151 0.05'),
  ...[0.1, 0.15, 0.2, 0.25, 0.3, 0.35, 0.4, 0.44].map((y): [number, number] => [
    0.151 - y * 0.026,
    y,
  ]),
  ...outline('0.134 0.52, 0.122 0.59, 0.1 0.645, 0.072 0.68, 0.056 0.7'),
  ...arc(HEAD.radius, HEAD.middle, 0.43, 10),
];

/** An arm hangs down from its shoulder, and the lantern hangs down from the hand. */
const ARM = outline(
  '0 -0.29, 0.034 -0.29, 0.037 -0.27, 0.043 -0.1, 0.046 -0.01, 0.036 0.028, 0 0.042',
);
const LANTERN: [Profile, number][] = [
  [outline('0 -0.2, 0.062 -0.2, 0.062 -0.18, 0 -0.18'), METAL],
  [outline('0.046 -0.18, 0.05 -0.13, 0.046 -0.08'), LIGHT],
  [outline('0.062 -0.08, 0.062 -0.068, 0.02 -0.035, 0.01 0, 0 0'), METAL],
];

/** Pieces that are turned around the y axis and look round everywhere */
class Lathe {
  private readonly positions: number[] = [];
  private readonly normals: number[] = [];
  private readonly indices: number[] = [];

  /** Returns how many corners the piece has */
  turn(profile: Profile, segments: number): number {
    const first = this.positions.length / 3;
    profile.forEach(([radius, height], i) => {
      const [out, up] = slopeAt(profile, i);
      for (let k = 0; k <= segments; k++) {
        const angle = (k / segments) * Math.PI * 2;
        const [sin, cos] = [Math.sin(angle), Math.cos(angle)];
        this.positions.push(sin * radius, height, cos * radius);
        this.normals.push(sin * out, up, cos * out);
      }
      if (i > 0) this.connect(first + (i - 1) * (segments + 1), segments);
    });
    return this.positions.length / 3 - first;
  }

  finish(): InstancedBufferGeometry {
    const geometry = new InstancedBufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(new Float32Array(this.positions), 3));
    geometry.setAttribute('normal', new BufferAttribute(new Float32Array(this.normals), 3));
    geometry.setIndex(this.indices);
    return geometry;
  }

  /** A ring of corners with the ring above it */
  private connect(ring: number, segments: number): void {
    for (let k = ring; k < ring + segments; k++) {
      const above = k + segments + 1;
      this.indices.push(k, k + 1, above + 1, k, above + 1, above);
    }
  }
}

/** The direction in which the surface looks: out and up */
function slopeAt(profile: Profile, i: number): [number, number] {
  const [radius, height] = profile[i];
  if (height > NECK) return [radius / HEAD.radius, (height - HEAD.middle) / HEAD.radius];
  const [before, after] = [
    profile[Math.max(0, i - 1)],
    profile[Math.min(profile.length - 1, i + 1)],
  ];
  const [out, up] = [after[1] - before[1], before[0] - after[0]];
  const length = Math.hypot(out, up) || 1;
  return [out / length, up / length];
}

export function peg(): InstancedBufferGeometry {
  const lathe = new Lathe();
  lathe.turn(BODY, 16);
  return lathe.finish();
}

/** Both arms and the lantern. Every corner knows its material and its side, 1 is the side with the lantern. */
export function arms(): InstancedBufferGeometry {
  const lathe = new Lathe();
  const [parts, sides]: number[][] = [[], []];
  const add = (profile: Profile, part: number, side: number) => {
    const count = lathe.turn(profile, 12);
    parts.push(...Array<number>(count).fill(part));
    sides.push(...Array<number>(count).fill(side));
  };
  for (const side of [1, -1]) {
    add(ARM, SLEEVE, side);
    add(arc(0.04, -0.31, 0, 7), HAND, side);
  }
  for (const [profile, part] of LANTERN) add(profile, part, 1);
  const geometry = lathe.finish();
  geometry.setAttribute('part', new BufferAttribute(new Float32Array(parts), 1));
  geometry.setAttribute('side', new BufferAttribute(new Float32Array(sides), 1));
  geometry.instanceCount = 1;
  return geometry;
}
