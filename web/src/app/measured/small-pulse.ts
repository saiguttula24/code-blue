import type { Beat } from '../pulse/heartbeat';
import { drawStrip, type Strip } from '../pulse/strip';

/** All small pulses have the same size, so that they can be compared with one look. */
export const WIDTH = 400;
export const HEIGHT = 34;
/** Seconds that a drawn beat stands for. With every real beat the line would be a black bar. */
const PACE = 6;
/** Seconds of the calm before the alarm */
const BEFORE = 14;

export interface SmallPulse {
  before: string;
  trouble: string;
  after: string;
}

/**
 * One run of the measuring as a pulse. The flat part is as long as the hospital did not work,
 * and if it was never repaired, the heartbeat does not come back.
 */
export function drawSmallPulse(seconds: number | undefined, longest: number): SmallPulse {
  const strip: Strip = {
    from: -BEFORE * 1000,
    to: longest * 1000,
    width: WIDTH,
    rest: HEIGHT * 0.74,
    rise: HEIGHT * 0.66,
  };
  const end = seconds === undefined ? strip.to : Math.min(seconds * 1000, strip.to);
  return {
    before: drawStrip(strip, beatEvery(strip.from, 0), strip.from, 0),
    trouble: drawStrip(strip, [], 0, end),
    after: seconds === undefined ? '' : drawStrip(strip, beatEvery(end, strip.to), end, strip.to),
  };
}

function beatEvery(from: number, to: number): Beat[] {
  const count = Math.floor((to - from) / (PACE * 1000));
  return Array.from({ length: count }, (_, index) => ({
    at: from + index * PACE * 1000,
    strength: 1,
  }));
}
