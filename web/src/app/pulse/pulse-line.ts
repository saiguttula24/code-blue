import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  input,
  viewChild,
} from '@angular/core';
import { HospitalLink } from '../hospital/hospital-link';
import type { Pen } from './pen';
import { startPen } from './start-pen';

/**
 * The heartbeat of the hospital, which needs work that gets done. In an emergency its ink is blue,
 * and during a case it is tied to the thread of the case file.
 */
@Component({
  selector: 'app-pulse-line',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<canvas #paper></canvas><span #tip class="tip" hidden></span>`,
  styleUrl: './pulse-line.css',
  host: { 'aria-hidden': 'true', '[class.emergency]': 'isEmergency()' },
})
export class PulseLine {
  readonly isEmergency = input(false);
  readonly isTied = input(false);
  private readonly hospital = inject(HospitalLink);
  private readonly destroyRef = inject(DestroyRef);
  private readonly paper = viewChild.required<ElementRef<HTMLCanvasElement>>('paper');
  private readonly tip = viewChild.required<ElementRef<HTMLElement>>('tip');
  private readonly isOpen = computed(() => !!this.hospital.snapshot());

  constructor() {
    let pen: Pen | undefined;
    effect(() => {
      if (!this.isOpen()) return;
      pen ??= this.start();
      pen.write(this.isEmergency() ? '--blue' : '--ink');
      pen.tie(this.isTied());
    });
  }

  private start(): Pen {
    return startPen(this.paper().nativeElement, this.tip().nativeElement, this.destroyRef, () => ({
      beats: this.hospital.beats,
      now: this.hospital.now(),
    }));
  }
}
