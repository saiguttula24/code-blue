import {
  DoubleSide,
  HalfFloatType,
  OrthographicCamera,
  Scene,
  Vector3,
  WebGLRenderTarget,
  type WebGLRenderer,
} from 'three';
import type { Building } from './building';
import { LIGHT_ON_TOP, drawnWith, still } from './drawing';
import { SHADE_FRAGMENT, SHADE_VERTEX, SURFACE_FRAGMENT, SURFACE_VERTEX } from './shaders/daylight';
import { ShadowMap } from './shadow-map';

/** The morning sun comes from the left, over the garden. */
export const TO_SUN = new Vector3(-0.86, 0.76, 0.42).normalize();
/** Larger than in reality, like through the curtain of a window */
const SUN_SIZE = 0.038;
const SUN_STEPS = 48;
const SKY_STEPS = 176;
const STEPS = SUN_STEPS + SKY_STEPS;
const GOLDEN = Math.PI * (3 - Math.sqrt(5));

/** More steps at once when the graphics card is quick, so that nobody waits long and the page never stutters */
const [FEWEST, MOST] = [2, 40];
const QUICK = 24;

/**
 * Works out once how much sun and sky every spot of the model gets: it looks at the model from two hundred directions
 * and adds up what each of them sees. That gives the soft shadows of real daylight, and later they cost nothing.
 */
export class Daylight {
  /** Draws whatever throws shadows and never bends */
  readonly shadeMaterial = drawnWith(
    SHADE_VERTEX,
    SHADE_FRAGMENT,
    {},
    {
      side: DoubleSide,
      colorWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: 1.5,
      polygonOffsetUnits: 2,
    },
  );
  readonly uniforms;
  private readonly map: WebGLRenderTarget;
  /** What the sun sees of the building, for people who walk through its shadow */
  private readonly buildingInSun = new ShadowMap(1536);
  private readonly oneStep = new ShadowMap(1536);
  private readonly direction = new Vector3();
  /** How much a step adds: to the sun, to the light of the sky, and to how much of the sky one sees */
  private readonly weight = new Vector3();
  private readonly shade = new Scene();
  private readonly surfaces = new Scene();
  private readonly camera = new OrthographicCamera();
  private step = 0;
  private atOnce = 8;
  private last = 0;

  /** Throws if the graphics card cannot add up light */
  constructor(
    private readonly renderer: WebGLRenderer,
    { shade, charts }: Building,
  ) {
    const canAddUp = ['EXT_color_buffer_float', 'EXT_color_buffer_half_float'];
    if (!canAddUp.some((name) => renderer.extensions.has(name))) {
      throw new Error('This graphics card cannot add up light.');
    }
    this.map = new WebGLRenderTarget(charts.width, charts.height, {
      type: HalfFloatType,
      depthBuffer: false,
    });
    this.uniforms = {
      lightMap: { value: this.map.texture },
      buildingInSun: { value: this.buildingInSun.depth },
      sunMatrix: { value: this.buildingInSun.matrix },
      toSun: { value: TO_SUN },
    };
    const step = {
      depth: { value: this.oneStep.depth },
      matrix: { value: this.oneStep.matrix },
      direction: { value: this.direction },
      weight: { value: this.weight },
    };
    const painter = drawnWith(SURFACE_VERTEX, SURFACE_FRAGMENT, step, {
      ...LIGHT_ON_TOP,
      side: DoubleSide,
      depthTest: false,
    });
    this.shade.add(still(shade, this.shadeMaterial));
    this.surfaces.add(still(charts.atlas(), painter));
  }

  /** Adds the light of a few more directions. True when all are done. */
  work(): boolean {
    if (this.step === 0) this.begin();
    this.findPace();
    const end = Math.min(STEPS, this.step + this.atOnce);
    for (; this.step < end; this.step++) this.add(this.step);
    this.renderer.setRenderTarget(null);
    if (this.step < STEPS) return false;
    this.oneStep.dispose();
    return true;
  }

  restart(): void {
    [this.step, this.last] = [0, 0];
  }

  /** The scenes share their pieces with the stage, which frees those. */
  dispose(): void {
    this.map.dispose();
    this.buildingInSun.dispose();
    this.oneStep.dispose();
  }

  get scenes(): Scene[] {
    return [this.shade, this.surfaces];
  }

  private begin(): void {
    this.buildingInSun.draw(this.renderer, [this.shade], TO_SUN);
    this.renderer.setRenderTarget(this.map);
    this.renderer.clear();
  }

  private findPace(): void {
    const now = performance.now();
    if (this.last) this.atOnce = Math.round(this.atOnce * (now - this.last < QUICK ? 1.6 : 0.6));
    this.atOnce = Math.min(MOST, Math.max(FEWEST, this.atOnce));
    this.last = now;
  }

  private add(step: number): void {
    if (step < SUN_STEPS) this.lookAtSun(step);
    else this.lookAtSky(step - SUN_STEPS);
    this.oneStep.draw(this.renderer, [this.shade], this.direction);
    this.renderer.setRenderTarget(this.map);
    this.renderer.render(this.surfaces, this.camera);
  }

  /** Evenly spread over the disk of the sun */
  private lookAtSun(step: number): void {
    const [radius, angle] = [Math.sqrt((step + 0.5) / SUN_STEPS) * SUN_SIZE, step * GOLDEN];
    const side = new Vector3(0, 1, 0).cross(TO_SUN).normalize();
    const up = new Vector3().crossVectors(TO_SUN, side);
    this.direction
      .copy(TO_SUN)
      .addScaledVector(side, Math.cos(angle) * radius)
      .addScaledVector(up, Math.sin(angle) * radius)
      .normalize();
    this.weight.set(1 / SUN_STEPS, 0, 0);
  }

  /** Evenly spread over the sky, which is brighter on the side of the sun */
  private lookAtSky(step: number): void {
    const y = (step + 0.5) / SKY_STEPS;
    const [flat, angle] = [Math.sqrt(1 - y * y), step * GOLDEN];
    const { direction } = this;
    direction.set(Math.cos(angle) * flat, y, Math.sin(angle) * flat);
    const share = 2 / SKY_STEPS;
    const brightness = 1 + 0.6 * (direction.x * TO_SUN.x + direction.z * TO_SUN.z);
    this.weight.set(0, share * brightness, share);
  }
}
