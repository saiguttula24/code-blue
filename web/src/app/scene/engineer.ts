import { Vector3, Vector4 } from 'three';
import type { Place } from '../../../../api/src/contract';
import { ENGINEER } from './looks';
import { ARRIVE, LEAVE, REPAIRS } from './spots';
import { Walker } from './walker';

const HASTE = 1.45;
/** Seconds of work before it goes on to the next spot of the same place */
const ROUND = 3.2;

/** Comes running with a lantern, works where it is sent, and raises the lantern when the visitor has to decide. */
export class Engineer {
  readonly look = ENGINEER;
  readonly walker = new Walker(0);
  readonly uniforms = {
    /** The arm with the lantern and the other one, 0 hangs down, a quarter turn points forward. Then the swing of the lantern. */
    arms: { value: new Vector3() },
    /** Where the lantern is and how bright it shines */
    lantern: { value: new Vector4() },
  };
  private place: Place | null = null;
  private isAsking = false;
  private spot = 0;
  private work = 0;

  constructor(private readonly isStill: boolean) {
    this.walker.appear(false);
  }

  send(place: Place | null): void {
    if (place === this.place) return;
    [this.place, this.spot, this.work] = [place, 0, 0];
    const { walker } = this;
    if (!place) this.isAsking = false;
    if (this.isStill) {
      walker.put(place ? REPAIRS[place][0] : LEAVE);
      walker.appear(place !== null);
      return;
    }
    if (!place) return walker.goTo(LEAVE);
    if (walker.isGone) walker.put(ARRIVE);
    walker.putDown();
    walker.goTo(REPAIRS[place][0], 0, HASTE);
  }

  ask(isOpen: boolean): void {
    this.isAsking = isOpen && this.place !== null;
  }

  /** dark: how dark it is around, 0 to 1. Then the lantern matters more. */
  step(seconds: number, time: number, viewer: number, dark: number): void {
    const { walker } = this;
    const isThere = this.place !== null && !walker.isWalking;
    const [asks, works] = [isThere && this.isAsking, isThere && !this.isAsking];
    if (!this.place && !walker.isWalking) walker.pickUp();
    if (works && this.place) this.goRound(this.place, seconds);
    walker.facing = asks ? viewer : undefined;

    const follow = (from: number, to: number) =>
      from + (to - from) * (this.isStill ? 1 : 1 - Math.exp(-9 * seconds));
    walker.stoop = follow(walker.stoop, works ? 0.36 + 0.07 * Math.sin(time * 2.1) : 0);
    walker.step(seconds, time, viewer);
    if (this.isStill) walker.turn = asks ? viewer : walker.spot.turn;

    const run = walker.speed > 0.3 ? Math.sin(time * 13) : 0;
    const { arms, lantern } = this.uniforms;
    arms.value.set(
      follow(
        arms.value.x,
        asks ? 2.85 + 0.12 * Math.sin(time * 2.4) : works ? 1.05 : 0.75 + run * 0.2,
      ),
      follow(
        arms.value.y,
        works ? 1.15 + 0.35 * Math.sin(time * 7.3) * Math.sin(time * 1.7) : asks ? 0.1 : -run * 0.9,
      ),
      Math.sin(time * (run ? 12 : 1.9)) * (run ? 0.35 : 0.06),
    );
    const forward = Math.sin(arms.value.x) * 0.3 + Math.sin(walker.stoop) * 0.5 + 0.06;
    const [sin, cos] = [Math.sin(walker.turn), Math.cos(walker.turn)];
    const height = 0.52 - Math.cos(arms.value.x) * 0.3;
    lantern.value.set(
      walker.x + sin * forward + cos * 0.15,
      walker.y + height,
      walker.z + cos * forward - sin * 0.15,
      Math.max(0, walker.presence) * (0.35 + 1.1 * dark),
    );
  }

  private goRound(place: Place, seconds: number): void {
    this.work += seconds;
    if (this.work < ROUND || this.isStill) return;
    [this.work, this.spot] = [0, (this.spot + 1) % REPAIRS[place].length];
    this.walker.goTo(REPAIRS[place][this.spot]);
  }
}
