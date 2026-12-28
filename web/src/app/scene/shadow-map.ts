import {
  DepthTexture,
  LessEqualCompare,
  LinearFilter,
  Matrix4,
  NearestFilter,
  OrthographicCamera,
  RedFormat,
  UnsignedIntType,
  Vector3,
  WebGLRenderTarget,
  type Scene,
  type WebGLRenderer,
} from 'three';
import { BOARD } from './floor-plan';

const MIDDLE = new Vector3((BOARD.x0 + BOARD.x1) / 2, 0.4, (BOARD.z0 + BOARD.z1) / 2);
const RADIUS = 10.9;
/** From -1 to 1 on the screen to 0 to 1 in a texture */
const TO_TEXTURE = new Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);

/** Sees the whole model from the direction of a light and remembers what is nearest. Everything behind that lies in shadow. */
export class ShadowMap {
  readonly depth: DepthTexture;
  readonly matrix = new Matrix4();
  private readonly target: WebGLRenderTarget;
  private readonly camera = new OrthographicCamera(-RADIUS, RADIUS, RADIUS, -RADIUS, 5, 45);

  constructor(size: number) {
    this.depth = new DepthTexture(size, size, UnsignedIntType);
    this.depth.compareFunction = LessEqualCompare;
    this.depth.minFilter = this.depth.magFilter = LinearFilter;
    this.target = new WebGLRenderTarget(size, size, {
      format: RedFormat,
      minFilter: NearestFilter,
      magFilter: NearestFilter,
      depthTexture: this.depth,
    });
  }

  draw(renderer: WebGLRenderer, scenes: Scene[], toLight: Vector3): void {
    const { camera, matrix } = this;
    const isSteep = toLight.y > 0.95;
    camera.up.set(0, isSteep ? 0 : 1, isSteep ? 1 : 0);
    camera.position.copy(MIDDLE).addScaledVector(toLight, 25);
    camera.lookAt(MIDDLE);
    camera.updateMatrixWorld();
    matrix.copy(TO_TEXTURE).multiply(camera.projectionMatrix).multiply(camera.matrixWorldInverse);
    renderer.setRenderTarget(this.target);
    renderer.clear();
    for (const scene of scenes) renderer.render(scene, camera);
  }

  /** Frees its memory on the graphics card. It gets new memory when it is drawn again. */
  dispose(): void {
    this.depth.dispose();
    this.target.dispose();
  }
}
