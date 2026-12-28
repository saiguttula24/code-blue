import { Vector3 } from 'three';
import type { Place } from '../../../../api/src/contract';
import { BOARD, TALL } from './floor-plan';
import { View } from './view';

const SIZES = [
  [320, 250],
  [320, 640],
  [390, 300],
  [599, 400],
  [768, 500],
  [907, 690],
  [1920, 800],
];
const PLACES: Place[] = ['check-in', 'waiting-room', 'doctors', 'lab', 'pharmacy', 'server-room'];

function viewOf([width, height]: number[]): View {
  const view = new View();
  view.resize(width, height);
  return view;
}

function onCanvas(
  view: View,
  [width, height]: number[],
  x: number,
  y: number,
  z: number,
): { x: number; y: number } {
  const point = new Vector3(x, y, z).project(view.camera);
  return { x: ((point.x + 1) / 2) * width, y: ((1 - point.y) / 2) * height };
}

describe('the camera', () => {
  it('shows the whole model at every size', () => {
    for (const size of SIZES) {
      const view = viewOf(size);
      for (const x of [BOARD.x0, BOARD.x1]) {
        for (const [y, z] of [
          [-0.4, BOARD.z0],
          [-0.4, BOARD.z1],
          [TALL, 0],
        ]) {
          const point = onCanvas(view, size, x, y, z);
          expect(point.x).toBeGreaterThan(0);
          expect(point.x).toBeLessThan(size[0]);
          expect(point.y).toBeGreaterThan(0);
          expect(point.y).toBeLessThan(size[1]);
        }
      }
    }
  });

  it('keeps every label inside the canvas', () => {
    for (const size of SIZES) {
      const view = viewOf(size);
      for (const { x, y } of PLACES.map((place) => view.labelOf(place))) {
        expect(x).toBeGreaterThanOrEqual(60);
        expect(x).toBeLessThanOrEqual(size[0] - 60);
        expect(y).toBeGreaterThanOrEqual(16);
        expect(y).toBeLessThanOrEqual(size[1] - 16);
      }
    }
  });

  it('finds the spot of the model under a point of the canvas', () => {
    const size = [907, 690];
    const view = viewOf(size);
    const { x, y } = onCanvas(view, size, 13, 0.3, 7);
    const spot = view.spotAt(x, y, 0.3);
    expect(spot.x).toBeCloseTo(13, 4);
    expect(spot.z).toBeCloseTo(7, 4);
  });
});
