import { DataTexture, LinearFilter, LinearMipmapLinearFilter, RepeatWrapping } from 'three';
import { dice } from './dice';

const SIZE = 256;

/** Smooth noise that repeats: how many bumps fit in along x and y, which channel gets it, and how strong it is */
interface Layer {
  wide: number;
  high: number;
  channel: number;
  strength: number;
}

/** The fibres of wood, which run along x. Red: fine ones, green: broad ones. Blue: felt. */
const LAYERS: Layer[] = [
  { wide: 4, high: 128, channel: 0, strength: 0.6 },
  { wide: 9, high: 64, channel: 0, strength: 0.4 },
  { wide: 2, high: 9, channel: 1, strength: 0.6 },
  { wide: 3, high: 22, channel: 1, strength: 0.4 },
  { wide: 128, high: 128, channel: 2, strength: 0.6 },
  { wide: 40, high: 40, channel: 2, strength: 0.4 },
];

function addNoise(data: Uint8Array, { wide, high, channel, strength }: Layer, seed: number): void {
  const random = dice(seed);
  const bumps = Float32Array.from({ length: wide * high }, () => random() * strength * 255);
  /** For every texel the bump before it, the one after it, and how far it is on the way */
  const steps = (count: number) =>
    Array.from({ length: SIZE }, (_, i) => {
      const at = (i / SIZE) * count;
      const [low, t] = [Math.floor(at), at % 1];
      return { low, next: (low + 1) % count, share: t * t * (3 - 2 * t) };
    });
  const columns = steps(wide);
  steps(high).forEach((row, y) => {
    const [above, below] = [row.low * wide, row.next * wide];
    for (let x = 0; x < SIZE; x++) {
      const { low, next, share } = columns[x];
      const top = bumps[above + low] + (bumps[above + next] - bumps[above + low]) * share;
      const bottom = bumps[below + low] + (bumps[below + next] - bumps[below + low]) * share;
      data[(y * SIZE + x) * 4 + channel] += top + (bottom - top) * row.share;
    }
  });
}

export function woodGrain(): DataTexture {
  const data = new Uint8Array(SIZE * SIZE * 4);
  LAYERS.forEach((layer, i) => addNoise(data, layer, i + 1));
  const texture = new DataTexture(data, SIZE, SIZE);
  texture.wrapS = texture.wrapT = RepeatWrapping;
  texture.magFilter = LinearFilter;
  texture.minFilter = LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.anisotropy = 2;
  texture.needsUpdate = true;
  return texture;
}
