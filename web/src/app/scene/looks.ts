/** The head of a figure that is 1 unit tall */
export const HEAD = { middle: 0.83, radius: 0.135 };

/** How somebody looks: painted wood, and a little taller or smaller */
export interface Look {
  coat: string;
  hair: string;
  size: number;
}

const COATS = [
  '#b4604a',
  '#c9954a',
  '#7b8450',
  '#9cab8b',
  '#c68e85',
  '#754f61',
  '#83573f',
  '#cdb28b',
  '#5a5551',
  '#9b433f',
];
const HAIR = [
  '#3a2a23',
  '#6b4a34',
  '#2c2725',
  '#c3a067',
  '#b5afa7',
  '#87492d',
  '#e4dfd8',
  '#54402f',
];

export const ENGINEER: Look = { coat: '#1d4ed0', hair: '#173a97', size: 1.12 };

/** Everybody looks different, and always the same. */
export function lookOf(id: number): Look {
  const mixed = Math.imul(id + 11, 2654435761) >>> 0;
  const isChild = mixed % 11 === 3;
  return {
    coat: COATS[mixed % COATS.length],
    hair: HAIR[(mixed >>> 8) % HAIR.length],
    size: isChild ? 0.72 : 0.98 + ((mixed >>> 16) % 100) * 0.0024,
  };
}

export const staffLook = (id: number): Look => ({ ...lookOf(id), coat: '#f3f0eb', size: 1.06 });
