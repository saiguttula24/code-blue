import { Scene, Vector2, WebGLRenderer, type Camera, type Vector3 } from 'three';
import { build } from './building';
import { Daylight, TO_SUN } from './daylight';
import { OVERLAY, drawnWith, still, type Uniforms } from './drawing';
import { Figures } from './figures';
import { halos } from './halos';
import { Machine } from './machine';
import { MODEL_FRAGMENT, MODEL_VERTEX, PAPER_FRAGMENT, PAPER_VERTEX } from './shaders/model';
import { ShadowMap } from './shadow-map';
import { woodGrain } from './textures';

/** More pixels than this for one CSS pixel nobody can see. */
const SHARPEST = 2;

/** The model on the graphics card: what is drawn, in which light, and in which order */
export class Stage {
  readonly figures: Figures;
  readonly machine: Machine;
  private readonly renderer: WebGLRenderer;
  private readonly daylight: Daylight;
  private readonly peopleInSun = new ShadowMap(1024);
  private readonly allInBeacon = new ShadowMap(1280);
  private readonly model = new Scene();
  private readonly stillShade = new Scene();
  private readonly movingShade = new Scene();
  private readonly size = new Vector2();
  private readonly grain = woodGrain();
  private isLit = false;

  /** Throws if there is no WebGL */
  constructor(canvas: HTMLCanvasElement, light: Uniforms, lantern: Uniforms) {
    this.renderer = new WebGLRenderer({
      canvas,
      alpha: true,
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setClearColor(0, 0);
    this.renderer.autoClear = false;
    const pieces = build();
    this.daylight = new Daylight(this.renderer, pieces);
    const uniforms = {
      ...light,
      ...lantern,
      ...this.daylight.uniforms,
      peopleInSun: { value: this.peopleInSun.depth },
      allInBeacon: { value: this.allInBeacon.depth },
      beaconMatrix: { value: this.allInBeacon.matrix },
      grain: { value: this.grain },
      canvas: { value: this.size },
    };
    const wood = drawnWith(MODEL_VERTEX, MODEL_FRAGMENT, uniforms);
    const paper = drawnWith(PAPER_VERTEX, PAPER_FRAGMENT, uniforms, OVERLAY);
    const { shadeMaterial } = this.daylight;
    this.figures = new Figures(uniforms);
    this.machine = new Machine(wood, shadeMaterial);
    this.model.add(
      still(pieces.model, wood),
      still(pieces.paper, paper),
      ...this.figures.meshes,
      ...this.machine.parts.map(({ mesh }) => mesh),
      halos(uniforms),
    );
    this.stillShade.add(still(pieces.shade, shadeMaterial));
    this.movingShade.add(...this.figures.shades, ...this.machine.parts.map(({ shade }) => shade));
    // The light has to be worked out again when the graphics card has lost everything
    canvas.addEventListener('webglcontextrestored', this.relight);
  }

  /** Works on the daylight for a moment. True when the model can be drawn. */
  prepare(): boolean {
    if (this.isLit) return true;
    this.isLit = this.daylight.work();
    if (this.isLit) this.allInBeacon.draw(this.renderer, [this.stillShade], TO_SUN);
    return this.isLit;
  }

  resize(width: number, height: number, sharpness: number): void {
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, SHARPEST) * sharpness);
    this.renderer.setSize(width, height, false);
    this.renderer.getDrawingBufferSize(this.size);
  }

  /** toBeacon: where the blue light comes from, if there is any */
  draw(camera: Camera, toBeacon?: Vector3): void {
    const { renderer } = this;
    this.peopleInSun.draw(renderer, [this.movingShade], TO_SUN);
    if (toBeacon) this.allInBeacon.draw(renderer, [this.stillShade, this.movingShade], toBeacon);
    renderer.setRenderTarget(null);
    renderer.clear();
    renderer.render(this.model, camera);
  }

  dispose(): void {
    this.renderer.domElement.removeEventListener('webglcontextrestored', this.relight);
    const { model, stillShade, movingShade, daylight } = this;
    for (const scene of [model, stillShade, movingShade, ...daylight.scenes]) dismantle(scene);
    this.daylight.dispose();
    this.peopleInSun.dispose();
    this.allInBeacon.dispose();
    this.grain.dispose();
    this.renderer.dispose();
  }

  private readonly relight = () => {
    this.isLit = false;
    this.daylight.restart();
  };
}

function dismantle(scene: Scene): void {
  scene.traverse((object) => {
    const { geometry, material } = object as Partial<ReturnType<typeof still>>;
    geometry?.dispose();
    material?.dispose();
  });
}
