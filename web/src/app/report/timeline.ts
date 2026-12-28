import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  input,
  signal,
} from '@angular/core';
import type { Beat } from '../pulse/heartbeat';
import { drawStrip, placeMarks, placeOn, type Strip } from '../pulse/strip';
import type { Moment } from '../visit/visit';

const WORDS: Record<Exclude<Moment['what'], 'end'>, string> = {
  broken: 'You broke it',
  alarm: 'Code blue',
  yes: 'You said yes',
  no: 'You said no',
};
/** Milliseconds of the calm before and after */
const BEFORE = 4000;
const AFTER = 7000;
const HEIGHT = 110;
/** Pixels, about the width of a letter and the height of a row of words */
const LETTER = 9.4;
const ROW = 26;

/** The whole case on one strip of paper, drawn from the real beats of the hospital */
@Component({
  selector: 'app-timeline',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './timeline.html',
  styleUrl: './timeline.css',
})
export class Timeline {
  readonly moments = input.required<Moment[]>();
  readonly beats = input.required<Beat[]>();
  readonly isRepaired = input.required<boolean>();
  /** What is written at the end of the case */
  readonly ending = input.required<string>();
  /** The clock of the hospital. The line goes on for some seconds after the end. */
  readonly now = input.required<number>();

  protected readonly height = HEIGHT;
  private readonly width = signal(0);

  private readonly strip = computed<Strip>(() => ({
    from: this.timeOf('broken') - BEFORE,
    to: this.timeOf('end') + (this.isRepaired() ? AFTER : 0),
    width: this.width(),
    rest: HEIGHT * 0.72,
    rise: HEIGHT * 0.6,
  }));
  /** Until here the strip is written */
  private readonly reached = computed(() => Math.min(this.now(), this.strip().to));
  protected readonly lines = computed(() => {
    const [strip, beats, alarm, end] = [
      this.strip(),
      this.beats(),
      this.timeOf('alarm'),
      this.timeOf('end'),
    ];
    return {
      before: drawStrip(strip, beats, strip.from, alarm),
      during: drawStrip(strip, beats, alarm, end),
      after: drawStrip(strip, beats, end, this.reached()),
    };
  });
  protected readonly marks = computed(() => {
    const strip = this.strip();
    const marks = this.moments().map(({ at, what }) => {
      const words = what === 'end' ? this.ending() : WORDS[what];
      return {
        what,
        words,
        at: placeOn(strip, at),
        width: words.length * LETTER,
        second: this.secondOf(at),
      };
    });
    return placeMarks(marks, strip.width).map((place, index) => ({ ...marks[index], ...place }));
  });
  protected readonly room = computed(
    () => Math.max(1, ...this.marks().map(({ row }) => row + 1)) * ROW,
  );

  constructor() {
    const element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    const measuring = new ResizeObserver(() => this.width.set(element.clientWidth));
    measuring.observe(element);
    inject(DestroyRef).onDestroy(() => measuring.disconnect());
  }

  private timeOf(what: Moment['what']): number {
    return this.moments().find((moment) => moment.what === what)?.at ?? 0;
  }

  private secondOf(at: number): number {
    return Math.round((at - this.timeOf('broken')) / 1000);
  }
}
