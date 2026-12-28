import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  input,
  viewChild,
} from '@angular/core';
import { HospitalLink } from '../hospital/hospital-link';
import { Connection } from '../runs/connection';
import { Printed } from './printed';

/** The line of a thought: how high, in how many corners, and how far it swings, in large squares */
const LENGTH = 3;
const CORNERS = 90;
const SWING = 0.3;
/** Several slow and fast waves on top of each other look like the ones on a monitor for the brain. */
const WAVES = [
  { size: 0.5, speed: 1.1, narrow: 2.1 },
  { size: 0.3, speed: -1.9, narrow: 5.3 },
  { size: 0.2, speed: 3.1, narrow: 11.7 },
];

/** The thread at a moment. It is calm at both ends, where the rest of it goes on. */
export function drawThought(seconds: number): string {
  const corners = Array.from({ length: CORNERS + 1 }, (_, index) => {
    const y = (index / CORNERS) * LENGTH;
    const room = Math.sin((Math.PI * index) / CORNERS) ** 0.6;
    const swing = WAVES.reduce(
      (sum, { size, speed, narrow }) => sum + size * Math.sin(narrow * y + speed * 2 * seconds),
      0,
    );
    return `${(room * SWING * swing).toFixed(3)} ${y.toFixed(3)}`;
  });
  return `M${corners.join('L')}`;
}

/**
 * The longest part of a run: the engineer thinks. Whoever watches can think along, because the strangest line
 * that it has just read stands here. The waves of a brain in the thread mean nothing more than that it thinks.
 * How long it will take, nobody knows, so there is only a clock.
 */
@Component({
  selector: 'app-thinking',
  imports: [Printed],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <svg viewBox="-1 0 2 3" preserveAspectRatio="none">
      <path #line vector-effect="non-scaling-stroke" />
    </svg>
    @if (isCutOff()) {
      <p class="clock"><strong>No connection.</strong> It goes on when you are online again.</p>
    } @else {
      <p class="clock"><strong>Thinks</strong> for {{ seconds() }} s</p>
      @if (evidence(); as evidence) {
        <p>It has just read this:</p>
        <app-printed [line]="evidence" />
      }
      @if (suspicion(); as suspicion) {
        <p>“{{ suspicion }}” Does that still fit?</p>
      } @else {
        <p>What could be behind it?</p>
      }
    }
  `,
  styleUrl: './thinking.css',
  host: { 'aria-hidden': 'true' },
})
export class Thinking {
  /** Milliseconds, the clock of the hospital */
  readonly since = input.required<number>();
  /** What it believed before it began to think again */
  readonly suspicion = input<string>();
  /** The line of the last result that is most different from a normal day */
  readonly evidence = input<string>();
  protected readonly isCutOff = inject(Connection).isLost;
  private readonly hospital = inject(HospitalLink);
  private readonly line = viewChild.required<ElementRef<SVGPathElement>>('line');
  protected readonly seconds = computed(() =>
    Math.max(0, Math.floor(((this.hospital.snapshot()?.now ?? 0) - this.since()) / 1000)),
  );

  constructor() {
    let next = 0;
    const isStill = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const draw = (now: number) => {
      this.line().nativeElement.setAttribute('d', drawThought(now / 1000));
      if (!isStill) next = requestAnimationFrame(draw);
    };
    afterNextRender(() => (next = requestAnimationFrame(draw)));
    inject(DestroyRef).onDestroy(() => cancelAnimationFrame(next));
  }
}
