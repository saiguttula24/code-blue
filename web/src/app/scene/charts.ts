import { BufferAttribute, BufferGeometry } from 'three';
import { Numbers } from './numbers';

export type Vector = [number, number, number];

const WIDTH = 1024;
export const SQUARE = [
  [0, 0],
  [1, 0],
  [0, 1],
  [1, 1],
] as const;

/** A flat surface with its own place in the light map */
interface Chart {
  corner: Vector;
  across: Vector;
  along: Vector;
  normal: Vector;
  width: number;
  height: number;
  left: number;
  top: number;
}

const length = ([x, y, z]: Vector) => Math.hypot(x, y, z);

/** Keeps an account of every surface of the model and finds a place for each one in the light map. */
export class Charts {
  height = 0;
  readonly width = WIDTH;
  private readonly charts: Chart[] = [];

  /** detail: texels per unit. Returns the number of the chart. */
  add(corner: Vector, across: Vector, along: Vector, normal: Vector, detail: number): number {
    const texels = (side: Vector) =>
      Math.max(2, Math.min(WIDTH, Math.round(length(side) * detail) + 1));
    return (
      this.charts.push({
        corner,
        across,
        along,
        normal,
        width: texels(across),
        height: texels(along),
        left: 0,
        top: 0,
      }) - 1
    );
  }

  /** Puts the charts side by side on shelves, the high ones first. */
  pack(): void {
    let [left, top, shelf] = [0, 0, 0];
    for (const chart of [...this.charts].sort((a, b) => b.height - a.height)) {
      if (left + chart.width > WIDTH) [left, top, shelf] = [0, top + shelf, 0];
      [chart.left, chart.top] = [left, top];
      left += chart.width;
      shelf = Math.max(shelf, chart.height);
    }
    this.height = top + shelf;
  }

  /** Where a spot of a chart lies in the light map. Its corners are in the middle of texels, so nothing leaks in from its neighbors. */
  placeOf(chart: number, s: number, t: number): [number, number] {
    const { left, top, width, height } = this.charts[chart];
    return [(left + 0.5 + s * (width - 1)) / WIDTH, (top + 0.5 + t * (height - 1)) / this.height];
  }

  /** Where a spot of the model lies on a level chart, 0 to 1 */
  spotOn(chart: number, x: number, z: number): [number, number] {
    const { corner, across, along } = this.charts[chart];
    return [(x - corner[0]) / across[0], (z - corner[2]) / along[2]];
  }

  /** One chart as a surface that can be drawn */
  sheet(number: number): BufferGeometry {
    const { corner, across, along } = this.charts[number];
    const [positions, lights] = [
      new Numbers(new Float32Array(16)),
      new Numbers(new Float32Array(16)),
    ];
    for (const [s, t] of SQUARE) {
      positions.add(
        corner[0] + across[0] * s + along[0] * t,
        corner[1] + across[1] * s + along[1] * t,
        corner[2] + across[2] * s + along[2] * t,
      );
      lights.add(...this.placeOf(number, s, t));
    }
    return new BufferGeometry()
      .setAttribute('position', positions.attribute(3))
      .setAttribute('light', lights.attribute(2))
      .setIndex([0, 2, 3, 0, 3, 1]);
  }

  /** All charts as rectangles that cover the light map and know which part of the model they show */
  atlas(): BufferGeometry {
    const count = this.charts.length;
    const [positions, normals, places] = [3, 3, 2].map(
      (size) => new Numbers(new Float32Array(count * 4 * size + 4)),
    );
    const indices = new Uint32Array(count * 6);
    this.charts.forEach(({ corner, across, along, normal, width, height, left, top }, chart) => {
      for (const [i, j] of SQUARE) {
        const s = i ? 1 + 0.5 / (width - 1) : -0.5 / (width - 1);
        const t = j ? 1 + 0.5 / (height - 1) : -0.5 / (height - 1);
        positions.add(
          corner[0] + across[0] * s + along[0] * t,
          corner[1] + across[1] * s + along[1] * t,
          corner[2] + across[2] * s + along[2] * t,
        );
        normals.add(normal[0], normal[1], normal[2]);
        places.add(
          ((left + i * width) / WIDTH) * 2 - 1,
          ((top + j * height) / this.height) * 2 - 1,
        );
      }
      [0, 1, 3, 0, 3, 2].forEach((corner, k) => (indices[chart * 6 + k] = chart * 4 + corner));
    });
    return new BufferGeometry()
      .setAttribute('position', positions.attribute(3))
      .setAttribute('normal', normals.attribute(3))
      .setAttribute('place', places.attribute(2))
      .setIndex(new BufferAttribute(indices, 1));
  }
}
