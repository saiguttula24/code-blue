import { PerspectiveCamera, Vector3 } from 'three';
import type { Place } from '../../../../api/src/contract';
import { BOARD, TALL, type Point } from './floor-plan';

/** From where one looks at the model */
interface Angle {
  /** In degrees: around the model, 0 looks from the garden, and above the table */
  around: number;
  above: number;
  /** Where the middle of every label belongs, as a share of the picture from the left and from the top */
  labels: Record<Place, [number, number]>;
}

const LARGE: Angle = {
  around: 32,
  above: 47,
  labels: {
    'check-in': [0.285, 0.535],
    'waiting-room': [0.245, 0.125],
    doctors: [0.6, 0.12],
    lab: [0.625, 0.69],
    pharmacy: [0.895, 0.265],
    'server-room': [0.13, 0.255],
  },
};
/** Small canvases show the short side, so that people are larger. The labels stand around the house, so far apart that all of them can be there. */
const SMALL: Angle = {
  around: 77,
  above: 50,
  labels: {
    'check-in': [0.05, 0.6],
    'waiting-room': [0.7, 0.055],
    doctors: [1, 0.3],
    lab: [0.42, 0.95],
    pharmacy: [1.02, 0.85],
    'server-room': [-0.1, 0.07],
  },
};
const SMALL_WIDTH = 600;
/** Half a label, in pixels: no label leaves the canvas */
const HALF_LABEL = { x: 66, y: 16 };

const DISTANCE = 46;
const [NEAR, FAR] = [20, 80];
/** Air around the model, as a share of its size */
const AIR = 0.045;
/** Degrees that the camera follows the pointer */
const LEAN = { around: 1.9, above: 1.3 };

const CENTER = new Vector3((BOARD.x0 + BOARD.x1) / 2, 0, (BOARD.z0 + BOARD.z1) / 2);
const OUTLINE = [
  ...[BOARD.x0, BOARD.x1].flatMap((x) => [BOARD.z0, BOARD.z1].map((z) => new Vector3(x, -0.46, z))),
  new Vector3(-0.16, TALL, -0.16),
  new Vector3(-0.16, TALL, 9.48),
  new Vector3(15.16, TALL, -0.16),
];

const radians = (degrees: number) => (degrees * Math.PI) / 180;
const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));

/** The camera. It always takes the same picture and fits it into the canvas, like a photo with `object-fit: contain`. */
export class View {
  readonly camera = new PerspectiveCamera();
  private angle = LARGE;
  private width = 0;
  private height = 0;
  /** Where the picture lies on the canvas, in pixels */
  private picture = { left: 0, top: 0, width: 0, height: 0 };

  /** The direction from the model to the visitor */
  get viewer(): number {
    return radians(this.angle.around);
  }

  resize(width: number, height: number): void {
    [this.width, this.height] = [width, height];
    this.angle = width < SMALL_WIDTH ? SMALL : LARGE;
    this.lean(0, 0);
    const seen = OUTLINE.map((corner) =>
      corner.clone().applyMatrix4(this.camera.matrixWorldInverse),
    ).map(({ x, y, z }) => [x / -z, y / -z]);
    const [xs, ys] = [seen.map(([x]) => x), seen.map(([, y]) => y)];
    const [left, right, bottom, top] = [
      Math.min(...xs),
      Math.max(...xs),
      Math.min(...ys),
      Math.max(...ys),
    ];
    const air = 2 * AIR * Math.max(right - left, top - bottom);
    const [wide, high] = [right - left + air, top - bottom + air];
    const scale = Math.min(width / wide, height / high);
    this.picture = {
      left: (width - wide * scale) / 2,
      top: (height - high * scale) / 2,
      width: wide * scale,
      height: high * scale,
    };

    const [x, y, halfWide, halfHigh] = [
      (left + right) / 2,
      (bottom + top) / 2,
      width / scale / 2,
      height / scale / 2,
    ];
    const { projectionMatrix, projectionMatrixInverse } = this.camera;
    projectionMatrix.makePerspective(
      (x - halfWide) * NEAR,
      (x + halfWide) * NEAR,
      (y + halfHigh) * NEAR,
      (y - halfHigh) * NEAR,
      NEAR,
      FAR,
    );
    projectionMatrixInverse.copy(projectionMatrix).invert();
  }

  /** Moves the camera a little, -1 to 1 in both directions, so that one feels the depth. */
  lean(x: number, y: number): void {
    const [around, above] = [
      radians(this.angle.around + x * LEAN.around),
      radians(this.angle.above - y * LEAN.above),
    ];
    const { camera } = this;
    camera.position
      .set(Math.sin(around) * Math.cos(above), Math.sin(above), Math.cos(around) * Math.cos(above))
      .multiplyScalar(DISTANCE)
      .add(CENTER);
    camera.lookAt(CENTER);
    camera.updateMatrixWorld();
  }

  /** The middle of the label of a place, in CSS pixels */
  labelOf(place: Place): { x: number; y: number } {
    const [across, down] = this.angle.labels[place];
    const { left, top, width, height } = this.picture;
    return {
      x: clamp(left + across * width, HALF_LABEL.x, this.width - HALF_LABEL.x),
      y: clamp(top + down * height, HALF_LABEL.y, this.height - HALF_LABEL.y),
    };
  }

  /** Which spot of the model lies under a point of the canvas, at this height */
  spotAt(x: number, y: number, height: number): Point {
    const { position } = this.camera;
    const ray = new Vector3((x / this.width) * 2 - 1, 1 - (y / this.height) * 2, 0.5)
      .unproject(this.camera)
      .sub(position);
    const share = (height - position.y) / ray.y;
    return { x: position.x + ray.x * share, z: position.z + ray.z * share };
  }
}
