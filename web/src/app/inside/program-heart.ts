import type { ServiceView } from '../../../../api/src/contract';
import type { Beat } from '../pulse/heartbeat';

/** Milliseconds between two beats of a program with its usual work, and at least with too much of it */
const USUAL_REST = 900;
const SHORTEST_REST = 240;
const LONGEST_REST = 4000;
/** Beats that are kept, enough for one line across a wide screen */
const KEPT = 80;

/** The heartbeat of one program: as fast as it gets requests, and weak if they fail */
export class ProgramHeart {
  readonly beats: Beat[] = [];
  /** Requests per second when it was seen for the first time, in a hospital that works */
  private usual = 0;

  listen(now: number, { state, requests, errors }: ServiceView): void {
    const last = this.beats.at(-1)?.at ?? 0;
    // The clock of a new hospital starts again.
    if (now < last) this.beats.length = 0;
    this.usual ||= requests;
    if (state !== 'running' || requests === 0) return;
    const rest = Math.min(
      LONGEST_REST,
      Math.max(SHORTEST_REST, (USUAL_REST * this.usual) / requests),
    );
    if (now >= last && now - last < rest) return;
    this.beats.push({ at: now, strength: 1 - errors });
    if (this.beats.length > KEPT) this.beats.shift();
  }
}
