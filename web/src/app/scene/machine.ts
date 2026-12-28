import type { Mesh, RawShaderMaterial } from 'three';
import { still } from './drawing';
import { MACHINE } from './floor-plan';
import { BIRCH, CLAY, COAL, OCHRE, WHITE } from './materials';
import { Workshop, outline } from './workshop';

const FULL_TURN = Math.PI * 2;
const TUBES = 12;
/** For one sample */
const SECONDS = 3.4;
const WHEEL = { x: -0.55, radius: 0.37 };
const TABLE = 0.47;

const ease = (t: number) => t * t * (3 - 2 * t);
/** From 0 to 1 while t runs from `from` to `to` */
const during = (t: number, from: number, to: number) =>
  ease(Math.min(1, Math.max(0, (t - from) / (to - from))));

interface Part {
  mesh: Mesh;
  shade: Mesh;
}

/** The analyzer of the lab: a wheel brings the samples, an arm takes a drop out of each and carries it over to the rack. */
export class Machine {
  readonly parts: Part[];
  private readonly wheel: Part;
  private readonly bridge: Part;
  private readonly needle: Part;
  private clock = 0;

  constructor(material: RawShaderMaterial, shade: RawShaderMaterial) {
    const part = (build: (shop: Workshop) => void): Part => {
      const shop = new Workshop(false);
      build(shop);
      const pieces = shop.finish();
      return { mesh: still(pieces.model, material), shade: still(pieces.shade, shade) };
    };
    this.wheel = part((shop) => {
      const disk = outline('0.47 0, 0.47 0.05, 0.44 0.06, 0 0.06');
      const hub = outline('0.09 0, 0.09 0.05, 0.07 0.07, 0 0.07');
      const tube = outline('0.034 0, 0.034 0.1, 0 0.1');
      const cap = outline('0.038 0, 0.038 0.035, 0 0.035');
      shop.turned(WHITE, [0, 0, 0], disk, { segments: 40 });
      shop.turned(BIRCH, [0, 0.06, 0], hub, { segments: 18 });
      for (let i = 0; i < TUBES; i++) {
        const angle = (i / TUBES) * FULL_TURN;
        const [x, z] = [Math.sin(angle) * WHEEL.radius, Math.cos(angle) * WHEEL.radius];
        shop.turned(WHITE, [x, 0.05, z], tube, { segments: 8 });
        shop.turned(i % 4 === 1 ? OCHRE : CLAY, [x, 0.15, z], cap, { segments: 8 });
      }
    });
    this.bridge = part((shop) => {
      shop.block(COAL, [0, 0, 0], [0.1, 0.05, 1.14]);
      shop.block(WHITE, [0, 0.04, 0], [0.17, 0.13, 0.2]);
    });
    this.needle = part((shop) => {
      shop.block(BIRCH, [0, 0.12, 0], [0.045, 0.42, 0.045], { edge: 0.008 });
      shop.turned(COAL, [0, 0, 0], outline('0.006 0, 0.012 0.12, 0 0.12'), { segments: 6 });
    });
    this.parts = [this.wheel, this.bridge, this.needle];
    this.step(0);
  }

  /** Fewer seconds than have passed make it slow, none stops it. */
  step(seconds: number): void {
    this.clock += seconds / SECONDS;
    const [round, t] = [Math.floor(this.clock), this.clock % 1];
    const [from, to] = [WHEEL.x + WHEEL.radius, 0.26 + (round % 6) * 0.096];
    const x = from + (to - from) * (during(t, 0.28, 0.48) - during(t, 0.76, 0.96));
    // Once into the tube on the wheel, once into the rack
    const dips =
      during(t, 0.06, 0.14) - during(t, 0.2, 0.28) + during(t, 0.5, 0.58) - during(t, 0.68, 0.76);
    const turn = ((round + during(t, 0.32, 0.6)) / TUBES + 0.25) * FULL_TURN;
    this.put(this.wheel, WHEEL.x, TABLE + 0.015, turn);
    this.put(this.bridge, x, TABLE + 0.57, 0);
    this.put(this.needle, x, TABLE + 0.42 - dips * 0.24, 0);
  }

  private put({ mesh, shade }: Part, x: number, y: number, turn: number): void {
    for (const object of [mesh, shade]) {
      object.position.set(MACHINE.x + x, y, MACHINE.z);
      object.rotation.y = turn;
      object.updateMatrix();
      object.updateMatrixWorld();
    }
  }
}
