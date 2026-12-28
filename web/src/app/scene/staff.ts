import { staffLook } from './looks';
import { POSTS, type Spot } from './spots';
import { Walker } from './walker';

/** The people in white. They go to whoever needs them, and back to their work. */
export class Staff {
  readonly figures = POSTS.map(({ rest }, i) => {
    const walker = new Walker(1000 + i);
    walker.put(rest);
    walker.appear(true);
    return { walker, look: staffLook(1000 + i) };
  });

  constructor(private readonly isStill: boolean) {}

  show(places: ReadonlyMap<number, Spot>, isUnseen = false): void {
    const busy = new Set(places.values());
    POSTS.forEach(({ rest, care }, i) => {
      const { walker } = this.figures[i];
      const spot = care.find(({ patient }) => busy.has(patient))?.spot ?? rest;
      if (this.isStill || isUnseen) walker.put(spot);
      else if (spot !== walker.spot) walker.goTo(spot, 0.25);
    });
  }

  step(seconds: number, time: number, viewer: number): void {
    for (const { walker } of this.figures) {
      // They bend over their work a little, each one in their own rhythm
      const isWorking = !walker.isWalking && !this.isStill;
      const goal = isWorking ? 0.1 + 0.08 * Math.sin(time * 1.3 + walker.seed * 2.3) : 0;
      walker.stoop += (goal - walker.stoop) * Math.min(1, seconds * 6);
      walker.step(seconds, time, viewer);
    }
  }
}
