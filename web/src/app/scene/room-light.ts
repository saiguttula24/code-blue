import { DataTexture, LinearFilter, RGFormat, Vector4 } from 'three';
import { BOARD, ROOMS, type Room } from './floor-plan';

const CELL = 0.1;
const COLUMNS = Math.ceil((BOARD.x1 - BOARD.x0) / CELL);
const ROWS = Math.ceil((BOARD.z1 - BOARD.z0) / CELL);
const NO_ROOM = 255;

const rise = (distance: number, width: number) => {
  if (!width) return 1;
  const t = Math.min(1, Math.max(0, distance / width));
  return t * t * (3 - 2 * t);
};

/** Also the cells on its walls, or the light would end before the wall begins */
const covers = ({ x0, z0, x1, z1 }: Room, x: number, z: number) =>
  x > x0 - CELL && x < x1 + CELL && z > z0 - CELL && z < z1 + CELL;

/** 1 inside a room, less towards its open sides */
function inside({ x0, z0, x1, z1, fade }: Room, x: number, z: number): number {
  const [left, back, right, front] = fade;
  return rise(x - x0, left) * rise(z - z0, back) * rise(x1 - x, right) * rise(z1 - z, front);
}

/** The texture keeps values up to 1, and a room can be brighter than the rest */
export const BRIGHTEST = 1.25;

/**
 * How bright the rooms are, seen from above: red is the daylight that a room keeps, green the light of its lamp.
 * Walls, furniture and people all look it up, so a room can go dark without any work for the rest of the model.
 */
export class RoomLight {
  readonly texture: DataTexture;
  /** Where the texture lies on the model: its corner, and 1 / size */
  readonly place = new Vector4(BOARD.x0, BOARD.z0, 1 / (COLUMNS * CELL), 1 / (ROWS * CELL));
  private readonly data = new Uint8Array(COLUMNS * ROWS * 2);
  private readonly rooms = new Uint8Array(COLUMNS * ROWS).fill(NO_ROOM);
  private readonly shares = new Float32Array(COLUMNS * ROWS);
  private readonly pools = new Float32Array(COLUMNS * ROWS);

  constructor() {
    for (let cell = 0; cell < this.rooms.length; cell++) {
      const x = BOARD.x0 + ((cell % COLUMNS) + 0.5) * CELL;
      const z = BOARD.z0 + (Math.floor(cell / COLUMNS) + 0.5) * CELL;
      const number = ROOMS.findIndex((room) => covers(room, x, z));
      if (number < 0) continue;
      const { lamp } = ROOMS[number];
      const away = Math.hypot(x - lamp.x, z - lamp.z) / lamp.reach;
      this.rooms[cell] = number;
      this.shares[cell] = inside(ROOMS[number], x, z);
      this.pools[cell] = this.shares[cell] * lamp.strength * Math.exp(-away * away);
    }
    this.texture = new DataTexture(this.data, COLUMNS, ROWS, RGFormat);
    this.texture.minFilter = this.texture.magFilter = LinearFilter;
    this.texture.unpackAlignment = 1;
    const full = ROOMS.map(() => 1);
    this.show(full, full, 1);
  }

  /** For every room: how much daylight it keeps, and how bright its lamp is. outside: the daylight everywhere else. */
  show(daylight: number[], lamps: number[], outside: number): void {
    const unit = 255 / BRIGHTEST;
    for (let cell = 0; cell < this.rooms.length; cell++) {
      const room = this.rooms[cell];
      if (room === NO_ROOM) this.data[cell * 2] = unit * outside;
      else {
        this.data[cell * 2] = unit * (outside + (daylight[room] - outside) * this.shares[cell]);
        this.data[cell * 2 + 1] = 255 * lamps[room] * this.pools[cell];
      }
    }
    this.texture.needsUpdate = true;
  }

  dispose(): void {
    this.texture.dispose();
  }
}
