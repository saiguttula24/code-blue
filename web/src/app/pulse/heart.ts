import type { Snapshot } from '../../../../api/src/contract';
import type { Beat } from './heartbeat';

/** Milliseconds between two beats of a hospital that gets its usual work done, and at most when it is weak */
const HEALTHY_REST = 840;
const WEAK_REST = 1500;

/**
 * Turns finished work into a heartbeat. The heart beats about once in a second as long as something gets
 * done: a check-in, a visit, a result, a prescription. Without work it stands still, and the line is flat.
 */
export class Heart {
  private lastBeat = 0;
  private done = 0;

  listen({ now, beats, pulse }: Snapshot): Beat | undefined {
    const strength = pulse / 100;
    const rest = WEAK_REST + (HEALTHY_REST - WEAK_REST) * strength;
    if (beats === this.done || now - this.lastBeat < rest) return undefined;
    this.done = beats;
    this.lastBeat = now;
    return { at: now, strength };
  }
}
