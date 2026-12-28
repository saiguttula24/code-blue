import type { Random } from './dice';
import { AMBULANCE_GLOW, type Kind } from './floor-plan';
import {
  BEECH,
  BIRCH,
  CLAY,
  COAL,
  CREAM,
  LEAVES,
  OAK,
  OCHRE,
  PAPER,
  ROSE,
  SAND,
  WALNUT,
  WHITE,
} from './materials';
import { outline, type Paint, type Profile, type Workshop } from './workshop';

/** glow: the small light that a piece has, if it has one */
type Build = (shop: Workshop, glow: number, random: Random) => void;

/** How sharp the edges are: not broken at all, or only a little */
const SHARP = { edge: 0 };
const FINE = { edge: 0.006 };
const SOFT = { edge: 0.03 };

const pick = <T>(list: T[], random: Random): T => list[Math.floor(random() * list.length)];

const ball = (radius: number, y: number, rings = 9): Profile =>
  Array.from({ length: rings + 1 }, (_, i) => {
    const angle = (i / rings) * Math.PI;
    return [Math.sin(angle) * radius, y - Math.cos(angle) * radius];
  });

const rod = (radius: number, height: number) =>
  outline(`${radius} 0, ${radius} ${height}, 0 ${height}`);

function legs(shop: Workshop, w: number, d: number, h: number, thick = 0.03): void {
  const [x, z] = [(w - thick) / 2, (d - thick) / 2];
  for (const at of [
    [-x, -z],
    [-x, z],
    [x, -z],
    [x, z],
  ]) {
    shop.block(BEECH, [at[0], 0, at[1]], [thick, h, thick], { edge: 0, detail: 16 });
  }
}

function lamp(shop: Workshop, x: number, y: number, z: number, height: number, glow: number): void {
  const foot = outline(`0.075 0, 0.075 0.012, 0.012 0.02, 0.012 ${height - 0.12}`);
  const shade = outline(`0 ${height - 0.15}, 0.115 ${height - 0.15}, 0.075 ${height}, 0 ${height}`);
  shop.turned(WALNUT, [x, y, z], foot, { segments: 10 });
  shop.glow = glow;
  shop.turned(PAPER, [x, y, z], shade, { segments: 16 });
  shop.glow = 0;
}

function screen(shop: Workshop, x: number, y: number, z: number, w: number, h: number): void {
  shop.block(COAL, [x, y, z], [0.06, 0.07, 0.05], SHARP);
  shop.block(COAL, [x, y + 0.05, z + 0.01], [w, h, 0.025], FINE);
}

/** Thin disks on a stick, as trees look in the models of architects */
function tree(shop: Workshop, paint: Paint, random: Random): void {
  const [height, width, disks] = [1.15 + random() * 0.45, 0.34 + random() * 0.12, 9];
  shop.turned(OAK, [0, 0, 0], rod(0.028, height), { segments: 8 });
  for (let i = 0; i < disks; i++) {
    const up = i / (disks - 1);
    const radius = width * Math.sin(Math.PI * (0.16 + 0.76 * up)) ** 0.8;
    const disk = outline(`0 0, ${radius} 0, ${radius} 0.025, 0 0.025`);
    shop.turned(paint, [0, 0.36 + up * (height - 0.4), 0], disk, { segments: 20 });
  }
}

export const BUILD: Record<Kind, Build> = {
  chair(shop) {
    legs(shop, 0.34, 0.34, 0.17);
    shop.block(BEECH, [0, 0.17, 0], [0.38, 0.035, 0.37]);
    shop.block(BEECH, [0, 0.27, -0.18], [0.38, 0.2, 0.03]);
    for (const x of [-0.13, 0.13]) shop.block(BEECH, [x, 0.2, -0.19], [0.03, 0.08, 0.025], SHARP);
  },

  'lab-chair'(shop) {
    shop.block(BEECH, [0, 0, -0.02], [0.3, 0.1, 0.34]);
    shop.block(WHITE, [0, 0.1, 0], [0.42, 0.11, 0.5], SOFT);
    shop.block(WHITE, [0, 0.2, -0.25], [0.42, 0.42, 0.1], SOFT);
    for (const x of [-0.26, 0.26]) shop.block(BEECH, [x, 0.12, 0.02], [0.07, 0.22, 0.44]);
  },

  bed(shop, _, random) {
    const blanket = pick([ROSE, SAND, CREAM, LEAVES, OCHRE], random);
    legs(shop, 1.08, 0.42, 0.18, 0.04);
    shop.block(BEECH, [0, 0.15, 0], [1.12, 0.05, 0.46]);
    shop.block(WHITE, [0, 0.2, 0], [1.08, 0.07, 0.43], SOFT);
    shop.block(WHITE, [0.4, 0.265, 0], [0.2, 0.05, 0.32], SOFT);
    shop.block(blanket, [-0.3, 0.205, 0], [0.44, 0.072, 0.445], SOFT);
  },

  'writing-desk'(shop, glow) {
    shop.block(BEECH, [0, 0.36, 0], [0.62, 0.03, 0.28]);
    for (const x of [-0.29, 0.29]) shop.block(BEECH, [x, 0, 0], [0.03, 0.36, 0.25], SHARP);
    screen(shop, 0.06, 0.39, -0.06, 0.3, 0.19);
    shop.block(WHITE, [0.06, 0.39, 0.06], [0.22, 0.012, 0.08], SHARP);
    lamp(shop, -0.21, 0.39, -0.03, 0.34, glow);
  },

  'front-desk'(shop, glow) {
    shop.block(WHITE, [0, 0, 0.13], [1.44, 0.44, 0.06]);
    for (const x of [-0.69, 0.69]) shop.block(WHITE, [x, 0, -0.04], [0.06, 0.44, 0.3]);
    shop.block(BEECH, [0, 0.44, 0], [1.5, 0.035, 0.44]);
    for (const x of [-0.12, 0.54]) {
      screen(shop, x, 0.475, 0.06, 0.28, 0.18);
      shop.block(WHITE, [x, 0.475, -0.1], [0.22, 0.012, 0.08], SHARP);
    }
    shop.block(WHITE, [0.22, 0.475, 0.01], [0.15, 0.012, 0.21], SHARP);
    lamp(shop, -0.6, 0.475, -0.04, 0.36, glow);
  },

  counter(shop, glow) {
    shop.block(WHITE, [0, 0, 0.12], [2.38, 0.44, 0.06]);
    for (const x of [-1.16, 0, 1.16]) shop.block(WHITE, [x, 0, -0.04], [0.06, 0.44, 0.28]);
    shop.block(BEECH, [0, 0.44, 0], [2.45, 0.035, 0.4]);
    for (const x of [-0.66, 0.53]) {
      shop.block(COAL, [x, 0.475, 0.03], [0.17, 0.09, 0.16]);
      shop.block(CREAM, [x + 0.2, 0.475, 0.02], [0.12, 0.1, 0.09]);
    }
    lamp(shop, 1.1, 0.475, 0, 0.36, glow);
  },

  shelves(shop, _, random) {
    const [width, height, depth, bays] = [2.85, 1.42, 0.28, 4];
    for (let i = 0; i <= bays; i++) {
      shop.block(BIRCH, [width * (i / bays - 0.5), 0, 0], [0.03, height, depth], FINE);
    }
    for (let y = 0.06; y < height; y += 0.27) {
      shop.block(BIRCH, [0, y, 0], [width, 0.022, depth], FINE);
      if (y > 1.3) return;
      for (let bay = 0; bay < bays; bay++) fillBay(shop, width * (bay / bays - 0.5), y, random);
    }
  },

  machine(shop) {
    shop.block(COAL, [0, 0, 0], [2.2, 0.08, 1.1]);
    shop.block(WHITE, [0, 0.08, 0], [2.3, 0.36, 1.2], SOFT);
    shop.block(BIRCH, [0, 0.44, 0], [2.3, 0.03, 1.2]);
    const rim = outline('0.55 0, 0.55 0.04, 0.5 0.04, 0.5 0.01');
    shop.turned(WHITE, [-0.55, 0.47, 0], rim, { segments: 36 });
    for (const z of [-0.5, 0.5]) {
      for (const x of [-1.08, 0.95]) shop.block(WHITE, [x, 0.47, z], [0.07, 0.52, 0.07]);
      shop.block(BEECH, [-0.065, 0.99, z], [2.1, 0.05, 0.07]);
    }
    for (const z of [-0.27, 0.27]) {
      shop.block(BEECH, [0.5, 0.47, z], [0.62, 0.07, 0.24]);
      for (let i = 0; i < 12; i++) {
        const [x, side] = [0.26 + (i % 6) * 0.096, i < 6 ? -0.06 : 0.06];
        const paint = i % 5 === 1 ? CLAY : WHITE;
        shop.turned(paint, [x, 0.54, z + side], rod(0.026, 0.075), { segments: 8 });
      }
    }
  },

  /** With a microscope */
  'bench-top'(shop, glow) {
    shop.block(WHITE, [0, 0, -0.02], [1.56, 0.42, 0.34]);
    shop.block(BEECH, [0, 0.42, 0], [1.6, 0.035, 0.4]);
    shop.block(COAL, [0.1, 0.455, -0.02], [0.14, 0.02, 0.18], SHARP);
    shop.block(COAL, [0.1, 0.455, -0.09], [0.05, 0.2, 0.04], FINE);
    shop.block(COAL, [0.1, 0.62, -0.02], [0.05, 0.05, 0.2], FINE);
    [0.1, 0.15, 0.08].forEach((height, i) => {
      shop.turned(CREAM, [-0.3 - i * 0.1, 0.455, -0.03], rod(0.035, height), { segments: 10 });
    });
    lamp(shop, 0.6, 0.455, 0, 0.36, glow);
  },

  cabinet(shop, glow) {
    shop.block(WHITE, [0, 0, 0], [0.38, 1.12, 0.5]);
    for (let i = 0; i < 9; i++) {
      shop.block(COAL, [0, 0.08 + i * 0.105, 0.25], [0.31, 0.085, 0.03], FINE);
    }
    shop.glow = glow;
    const signal: Profile = [[0.06, 0], [0.06, 0.02], ...ball(0.05, 0.03, 6).slice(3)];
    shop.turned(WHITE, [0, 1.12, 0.14], signal, { segments: 12 });
    for (const y of [0.115, 0.325, 0.64, 0.85]) {
      shop.block(WHITE, [0.1, y, 0.268], [0.035, 0.02, 0.01], SHARP);
    }
    shop.glow = 0;
  },

  table(shop) {
    legs(shop, 0.64, 0.38, 0.2);
    shop.block(BEECH, [0, 0.2, 0], [0.72, 0.03, 0.44]);
    [CLAY, CREAM, LEAVES].forEach((paint, i) => {
      shop.group(-0.18 + i * 0.17, 0.23, i % 2 ? 0.05 : -0.05, 0.4 - i * 0.5, () => {
        shop.block(paint, [0, 0, 0], [0.12, 0.012, 0.16], SHARP);
      });
    });
  },

  'floor-lamp'(shop, glow) {
    lamp(shop, 0, 0, 0, 1.1, glow);
  },

  plant(shop) {
    shop.turned(CLAY, [0, 0, 0], outline('0.085 0, 0.12 0.19, 0.1 0.19, 0.1 0.17, 0 0.17'));
    shop.turned(LEAVES, [0, 0, 0], ball(0.17, 0.35));
    shop.turned(LEAVES, [0.07, 0, 0.04], ball(0.11, 0.52));
  },

  barrier(shop) {
    const post = outline('0.055 0, 0.055 0.015, 0.014 0.02, 0.014 0.36, 0.022 0.37, 0 0.39');
    for (let i = 0; i < 5; i++) {
      shop.turned(WALNUT, [-1.55 + i * 0.775, 0, 0], post, { segments: 8 });
    }
    shop.block(CLAY, [0, 0.31, 0], [3.1, 0.022, 0.012], SHARP);
  },

  'green-tree': (shop, _, random) => tree(shop, LEAVES, random),
  'birch-tree': (shop, _, random) => tree(shop, BIRCH, random),

  planter(shop, _, random) {
    shop.block(OAK, [0, 0, 0], [1.6, 0.2, 0.3]);
    shop.block(WALNUT, [0, 0.18, 0], [1.52, 0.03, 0.22], SHARP);
    for (let i = 0; i < 7; i++) {
      const paint = pick([LEAVES, LEAVES, ROSE, LEAVES, OCHRE], random);
      const bush = ball(0.085 + random() * 0.04, 0.06, 7);
      shop.turned(paint, [-0.64 + i * 0.213, 0.2, (random() - 0.5) * 0.08], bush, { segments: 10 });
    }
  },

  'garden-bench'(shop) {
    for (const x of [-0.42, 0.42]) shop.block(OAK, [x, 0, 0], [0.05, 0.17, 0.28]);
    for (const z of [-0.11, 0, 0.11]) shop.block(BEECH, [0, 0.17, z], [1.1, 0.03, 0.09]);
  },

  ambulance(shop) {
    const tire = outline('0 -0.05, 0.15 -0.05, 0.17 -0.03, 0.17 0.03, 0.15 0.05, 0 0.05');
    const hub = outline('0 -0.06, 0.07 -0.06, 0.07 0.06, 0 0.06');
    for (const [x, z] of [
      [-0.62, -0.4],
      [-0.62, 0.4],
      [0.62, -0.4],
      [0.62, 0.4],
    ]) {
      shop.turned(COAL, [x, 0.17, z], tire, { segments: 20, isLying: true });
      shop.turned(BEECH, [x, 0.17, z], hub, { segments: 14, isLying: true });
    }
    shop.block(BEECH, [0, 0.13, 0], [2.06, 0.1, 0.78]);
    shop.block(WHITE, [-0.3, 0.23, 0], [1.42, 0.68, 0.84], SOFT);
    shop.block(WHITE, [0.7, 0.23, 0], [0.6, 0.3, 0.8], SOFT);
    shop.block(COAL, [0.56, 0.53, 0], [0.3, 0.3, 0.74], SOFT);
    shop.block(WHITE, [0.53, 0.83, 0], [0.34, 0.05, 0.78], SOFT);
    shop.block(CLAY, [-0.3, 0.4, 0.421], [1.42, 0.08, 0.012], SHARP);
    shop.block(CLAY, [-0.35, 0.91, 0], [0.5, 0.012, 0.16], SHARP);
    shop.block(CLAY, [-0.35, 0.91, 0], [0.16, 0.013, 0.5], SHARP);
    shop.glow = AMBULANCE_GLOW;
    shop.block(WHITE, [0.53, 0.88, 0], [0.1, 0.07, 0.5], SOFT);
    shop.glow = 0;
  },
};

/** Boxes and bottles between two boards of a shelf */
function fillBay(shop: Workshop, left: number, y: number, random: Random): void {
  const goods = [WHITE, WHITE, CREAM, SAND, ROSE, CLAY, OCHRE, LEAVES, PAPER];
  for (let x = left + 0.025; x < left + 0.6;) {
    const [w, h, d] = [0.05 + random() * 0.09, 0.09 + random() * 0.12, 0.13 + random() * 0.06];
    if (random() > 0.12) {
      shop.block(pick(goods, random), [x + w / 2, y + 0.022, 0.03], [w, h, d], FINE);
    }
    x += w + 0.008 + (random() > 0.85 ? 0.08 : 0);
  }
}
