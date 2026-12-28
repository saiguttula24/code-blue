import { Cut, type Paint } from './workshop';

const painted = (color: string, cut?: Cut): Paint => ({ color, grain: 0.04, cut });
const wood = (color: string, cut?: Cut): Paint => ({ color, grain: 0.8, cut });

export const WHITE = painted('#f3f0ea');
export const FLOOR = painted('#eeebe4');
export const PANELS = painted('#eeebe4', Cut.Panels);
export const TILES = painted('#efede8', Cut.Tiles);
export const PLANKS = wood('#ecdabc', Cut.Planks);
export const STONE = painted('#e2ddd2', Cut.Planks);
export const PAPER = painted('#f4eee2');
export const EDGE = wood('#e5cda7', Cut.Plywood);
export const BIRCH = wood('#e4cba5');
export const BEECH = wood('#d8b083');
export const OAK = wood('#b58a60');
export const WALNUT = wood('#6d4d39');
export const COAL = painted('#46423f');
export const LAWN = painted('#b3b896', Cut.Felt);
export const GRAVEL = painted('#ddd6c8', Cut.Felt);
export const LEAVES = painted('#8d9a75');
export const CLAY = painted('#b86f52');
export const CREAM = painted('#e9dcc1');
export const ROSE = painted('#c9958a');
export const SAND = painted('#cdb891');
export const OCHRE = painted('#c4964a');
