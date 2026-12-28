import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import type { Measuring } from '../../../../api/src/contract';
import { drawStrip, type Strip } from '../pulse/strip';

const WIDTH = 600;
const HEIGHT = 40;

/** The same breakdowns with less and less help. Every repaired one is a beat, and the others are a flat line. */
@Component({
  selector: 'app-comparison',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './comparison.html',
  styleUrl: './comparison.css',
})
export class Comparison {
  readonly comparisons = input.required<NonNullable<Measuring['comparisons']>>();
  protected readonly box = `0 0 ${WIDTH} ${HEIGHT}`;
  protected readonly rows = computed(() =>
    this.comparisons().map((row) => ({ ...row, ...drawShare(row.repaired, row.of) })),
  );
}

/** One piece of the line for every breakdown, the repaired ones first */
export function drawShare(repaired: number, of: number): { beating: string; flat: string } {
  const strip: Strip = { from: 0, to: of, width: WIDTH, rest: HEIGHT * 0.74, rise: HEIGHT * 0.66 };
  const beats = Array.from({ length: repaired }, (_, index) => ({ at: index + 0.3, strength: 1 }));
  return {
    beating: drawStrip(strip, beats, 0, repaired),
    flat: drawStrip(strip, [], repaired, of),
  };
}
