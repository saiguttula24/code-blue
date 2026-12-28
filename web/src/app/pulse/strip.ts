import type { Beat } from './heartbeat';

/** A strip of paper with a longer time on it. All lengths are pixels, times are milliseconds. */
export interface Strip {
  from: number;
  to: number;
  width: number;
  /** Where the line rests, and how far a healthy beat rises above it */
  rest: number;
  rise: number;
}

/** So wide is a beat on such a strip. In its true width nobody could see it. */
const BEAT = 15;

/** With less room than this its small waves would only be noise. */
const NARROW = 10;
/** Beats that are closer together would be a black bar, so some of them are left out. */
const CLOSEST = 6;

/** The corners of one beat: shares of its width and of its height, upwards */
const HEALTHY = [
  [0.16, 0.1],
  [0.3, 0],
  [0.36, -0.12],
  [0.45, 1],
  [0.54, -0.26],
  [0.61, 0],
  [0.8, 0.24],
  [1, 0],
];
const WEAK = [
  [0.4, 0.42],
  [0.72, -0.2],
  [1, 0],
];
const HEALTHY_BUT_NARROW = [
  [0.3, 0],
  [0.45, 1],
  [0.6, -0.2],
  [0.7, 0],
];
const WEAK_AND_NARROW = [
  [0.25, 0],
  [0.45, 0.34],
  [0.65, 0],
];

export const placeOn = ({ from, to, width }: Strip, at: number): number =>
  round(((at - from) / (to - from)) * width);

/** The pulse line between two moments, as a path for an SVG */
export function drawStrip(strip: Strip, beats: Beat[], from = strip.from, to = strip.to): string {
  const { rest, rise } = strip;
  const inside = leaveRoom(
    strip,
    beats.filter(({ at }) => at >= from && at < to),
  );
  const parts = [`M${placeOn(strip, from)} ${rest}`];
  inside.forEach(({ at, strength }, index) => {
    const start = placeOn(strip, at);
    const next = placeOn(strip, inside[index + 1]?.at ?? to);
    const width = Math.min(BEAT, next - start);
    const [healthy, weak] =
      next - start < NARROW ? [HEALTHY_BUT_NARROW, WEAK_AND_NARROW] : [HEALTHY, WEAK];
    const corners = strength > 0.5 ? healthy : weak;
    parts.push(`H${start}`);
    for (const [x, y] of corners)
      parts.push(`L${round(start + x * width)} ${round(rest - y * rise)}`);
  });
  return `${parts.join('')}H${placeOn(strip, to)}`;
}

function leaveRoom(strip: Strip, beats: Beat[]): Beat[] {
  let last = -Infinity;
  return beats.filter(({ at }) => {
    const place = placeOn(strip, at);
    if (place - last < CLOSEST) return false;
    last = place;
    return true;
  });
}

function round(value: number): number {
  return Math.round(value * 10) / 10;
}

export interface Mark {
  /** Pixels from the left end of the strip */
  at: number;
  /** How much room its words need */
  width: number;
}

/** Words that would cover each other stand in different rows. Whatever would leave the strip stands before its mark. */
export function placeMarks(marks: Mark[], width: number): { row: number; isBefore: boolean }[] {
  const ends: number[] = [];
  return marks.map((mark) => {
    const isBefore = mark.at + mark.width > width;
    const start = isBefore ? mark.at - mark.width : mark.at;
    let row = ends.findIndex((end) => end <= start);
    if (row < 0) row = ends.length;
    ends[row] = start + mark.width;
    return { row, isBefore };
  });
}
