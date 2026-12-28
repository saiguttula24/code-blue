import {
  BufferAttribute,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  type Mesh,
} from 'three';
import { LIGHT_ON_TOP, drawnWith, still, type Uniforms } from './drawing';
import { AMBULANCE_GLOW, FURNITURE, roomOf, lampGlow } from './floor-plan';
import { HALO_FRAGMENT, HALO_VERTEX } from './shaders/halo';

/** Where the lamp of a piece hangs, seen from the piece: to the right, up and forward */
const LAMPS: Partial<Record<string, [number, number, number]>> = {
  'writing-desk': [-0.21, 0.65, -0.03],
  'front-desk': [-0.6, 0.76, -0.04],
  counter: [1.1, 0.76, 0],
  'bench-top': [0.6, 0.74, 0],
  'floor-lamp': [0, 1.02, 0],
  ambulance: [0.53, 0.95, 0],
};

/** The soft shine around small lights, which one sees only when it is dark. The first one belongs to the lantern. */
export function halos(uniforms: Uniforms): Mesh {
  const [places, glows]: number[][] = [[0, 0, 0], [0]];
  for (const { kind, x, z, turn } of FURNITURE) {
    const lamp = LAMPS[kind];
    if (!lamp) continue;
    const [right, up, forward] = lamp;
    const [sin, cos] = [Math.sin(turn), Math.cos(turn)];
    places.push(x + right * cos + forward * sin, up, z + forward * cos - right * sin);
    glows.push(kind === 'ambulance' ? AMBULANCE_GLOW : lampGlow(roomOf({ x, z })));
  }
  const geometry = new InstancedBufferGeometry();
  const corners = new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]);
  geometry.setAttribute('position', new BufferAttribute(corners, 3));
  geometry.setAttribute('place', new InstancedBufferAttribute(new Float32Array(places), 3));
  geometry.setAttribute('glow', new InstancedBufferAttribute(new Float32Array(glows), 1));
  geometry.setIndex([0, 1, 2, 0, 2, 3]);
  geometry.instanceCount = glows.length;
  return still(geometry, drawnWith(HALO_VERTEX, HALO_FRAGMENT, uniforms, LIGHT_ON_TOP));
}
