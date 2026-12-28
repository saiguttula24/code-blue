import {
  BufferAttribute,
  Color,
  DynamicDrawUsage,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  type Mesh,
} from 'three';
import { OVERLAY, drawnWith, still, type Uniforms } from './drawing';
import { ENGINEER, type Look } from './looks';
import { arms, peg } from './peg';
import { SHADE_FRAGMENT } from './shaders/daylight';
import {
  ARM_FRAGMENT,
  ARM_SHADE_VERTEX,
  ARM_VERTEX,
  CONTACT_FRAGMENT,
  CONTACT_VERTEX,
  FIGURE_FRAGMENT,
  FIGURE_SHADE_VERTEX,
  FIGURE_VERTEX,
} from './shaders/figure';
import type { Walker } from './walker';

const MOST = 128;

function changing(size: number): InstancedBufferAttribute {
  const attribute = new InstancedBufferAttribute(new Float32Array(MOST * size), size);
  attribute.setUsage(DynamicDrawUsage);
  return attribute;
}

function square(): InstancedBufferGeometry {
  const corners = new Float32Array([-1, 0, -1, -1, 0, 1, 1, 0, 1, 1, 0, -1]);
  const geometry = new InstancedBufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(corners, 3));
  geometry.setIndex([0, 1, 2, 0, 2, 3]);
  return geometry;
}

/** Draws all wooden figures at once. The first one is the engineer, the only one with arms. */
export class Figures {
  readonly meshes: Mesh[];
  readonly shades: Mesh[];
  /** What the shaders know about every figure: its place, its posture, its coat and size, and its hair */
  private readonly spots = changing(4);
  private readonly poses = changing(4);
  private readonly bodies = changing(4);
  private readonly hairs = changing(3);
  private readonly people = this.furnish(peg());
  private readonly contacts = this.furnish(square());
  private readonly color = new Color();

  constructor(light: Uniforms) {
    const engineer = this.furnish(arms());
    const uniforms = { ...light, coat: { value: new Color(ENGINEER.coat) } };
    const shadeOf = (vertexShader: string) =>
      drawnWith(vertexShader, SHADE_FRAGMENT, uniforms, { colorWrite: false });
    this.meshes = [
      still(this.people, drawnWith(FIGURE_VERTEX, FIGURE_FRAGMENT, uniforms)),
      still(engineer, drawnWith(ARM_VERTEX, ARM_FRAGMENT, uniforms)),
      still(this.contacts, drawnWith(CONTACT_VERTEX, CONTACT_FRAGMENT, {}, OVERLAY)),
    ];
    this.shades = [
      still(this.people, shadeOf(FIGURE_SHADE_VERTEX)),
      still(engineer, shadeOf(ARM_SHADE_VERTEX)),
    ];
  }

  update(figures: { walker: Walker; look: Look }[]): void {
    const count = Math.min(MOST, figures.length);
    for (let i = 0; i < count; i++) this.place(i, figures[i]);
    for (const attribute of [this.spots, this.poses, this.bodies, this.hairs]) {
      attribute.needsUpdate = true;
    }
    this.people.instanceCount = this.contacts.instanceCount = count;
  }

  private place(i: number, { walker, look }: { walker: Walker; look: Look }): void {
    const { x, z } = walker.place;
    // Figures are put down from above and grow a little on the way
    const presence = Math.max(0, walker.presence);
    const [drop, size] = [(1 - presence) ** 2 * 0.7, look.size * (0.6 + 0.4 * presence)];
    this.spots.setXYZW(i, x, walker.y + drop, z, walker.twist);
    this.poses.setXYZW(i, walker.bow, walker.tilt, walker.sit, walker.look);
    const coat = this.color.set(look.coat);
    this.bodies.setXYZW(i, coat.r, coat.g, coat.b, presence ? size : 0);
    const hair = this.color.set(look.hair);
    this.hairs.setXYZ(i, hair.r, hair.g, hair.b);
  }

  private furnish(geometry: InstancedBufferGeometry): InstancedBufferGeometry {
    geometry.setAttribute('spot', this.spots);
    geometry.setAttribute('pose', this.poses);
    geometry.setAttribute('body', this.bodies);
    geometry.setAttribute('hair', this.hairs);
    return geometry;
  }
}
