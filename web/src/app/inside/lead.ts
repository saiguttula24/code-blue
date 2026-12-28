import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  inject,
  input,
  viewChild,
} from '@angular/core';
import { HospitalLink } from '../hospital/hospital-link';
import type { Beat } from '../pulse/heartbeat';
import { startPen } from '../pulse/start-pen';

/** The line of one program. Doctors call the lines of a heart monitor leads. */
@Component({
  selector: 'app-lead',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<canvas #paper></canvas><span #tip class="tip" hidden></span>`,
  styleUrl: '../pulse/pulse-line.css',
  host: { 'aria-hidden': 'true' },
})
export class Lead {
  readonly beats = input.required<Beat[]>();
  private readonly paper = viewChild.required<ElementRef<HTMLCanvasElement>>('paper');
  private readonly tip = viewChild.required<ElementRef<HTMLElement>>('tip');

  constructor() {
    const [hospital, destroyRef] = [inject(HospitalLink), inject(DestroyRef)];
    afterNextRender(() =>
      startPen(this.paper().nativeElement, this.tip().nativeElement, destroyRef, () => ({
        beats: this.beats(),
        now: hospital.now(),
      })),
    );
  }
}
