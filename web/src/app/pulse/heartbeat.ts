/** One heartbeat of the hospital */
export interface Beat {
  /** Milliseconds, the clock of the hospital */
  at: number;
  /** How much of its usual work the hospital got done at this moment, 0 to 1 */
  strength: number;
}

/** A part of a heartbeat. `at` and `width` are seconds, counted from the peak of the beat. */
interface Wave {
  at: number;
  width: number;
  height: number;
}

/** The waves that doctors call P, Q, R, S and T */
const HEALTHY: Wave[] = [
  { at: -0.17, width: 0.026, height: 0.12 },
  { at: -0.032, width: 0.009, height: -0.1 },
  { at: 0, width: 0.0115, height: 1 },
  { at: 0.032, width: 0.011, height: -0.24 },
  { at: 0.25, width: 0.05, height: 0.27 },
];
/** The beat of a failing heart: broad, low, and without its small waves */
const WEAK: Wave[] = [
  { at: 0, width: 0.05, height: 0.5 },
  { at: 0.17, width: 0.07, height: -0.26 },
];

/** Seconds before and after its peak in which a beat can be seen */
export const REACH = 0.5;

/** The height of the pulse line at a moment: about 1 at the peak of a healthy beat, 0 where nothing gets done */
export function lineAt(beats: Beat[], at: number): number {
  let height = 0;
  for (const beat of beats) {
    const seconds = (at - beat.at) / 1000;
    if (Math.abs(seconds) > REACH) continue;
    height +=
      beat.strength * heightOf(HEALTHY, seconds) + (1 - beat.strength) * heightOf(WEAK, seconds);
  }
  return height;
}

const heightOf = (waves: Wave[], seconds: number): number =>
  waves.reduce(
    (sum, { at, width, height }) =>
      sum + height * Math.exp(-((seconds - at) ** 2) / (2 * width ** 2)),
    0,
  );
