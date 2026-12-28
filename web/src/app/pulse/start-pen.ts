import type { DestroyRef } from '@angular/core';
import { type Look, Pen } from './pen';

/** Milliseconds that a line is behind the hospital: a beat begins with small waves before its peak. */
const BEHIND = 350;
/** Milliseconds between two strokes for people who want less motion */
const CALM_PACE = 1000;

/** A pen that draws as long as its component lives */
export function startPen(
  paper: HTMLCanvasElement,
  tip: HTMLElement,
  destroyRef: DestroyRef,
  look: () => Look,
): Pen {
  const pen = new Pen(paper, tip, () => {
    const { beats, now } = look();
    return { beats, now: now - BEHIND };
  });
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) pen.pace = CALM_PACE;
  const stop = new AbortController();
  destroyRef.onDestroy(() => stop.abort());
  pen.run(stop.signal);
  return pen;
}
