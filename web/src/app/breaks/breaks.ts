import {
  afterNextRender,
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import type { FaultId, Place } from '../../../../api/src/contract';
import { HospitalLink } from '../hospital/hospital-link';
import { Kiosk } from '../kiosk/kiosk';
import { Runs } from '../runs/runs';
import { LINE_COLORS } from '../scene/colors';
import { Visit } from '../visit/visit';
import { PLACE_NAMES, PLACES } from '../words';
import { listenForClose } from './listen-for-close';

/** The sign that leads to everything that can be broken, with the lines from the floor of the hospital */
@Component({
  selector: 'app-breaks',
  imports: [Kiosk],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './breaks.html',
  styleUrl: './breaks.css',
})
export class Breaks {
  /** The place that the visitor has tapped in the model */
  readonly place = input<Place>();
  readonly closed = output<void>();
  /** The place of the break that the visitor points at */
  readonly pointed = output<Place | undefined>();

  private readonly visit = inject(Visit);
  private readonly runs = inject(Runs);
  private readonly faults = inject(HospitalLink).faults;
  protected readonly isLive = this.runs.isLive;
  protected readonly wantsTwo = signal(false);
  protected readonly first = signal<FaultId | undefined>(undefined);
  protected readonly lines = computed(() =>
    PLACES.map((place) => ({
      place,
      name: PLACE_NAMES[place],
      color: LINE_COLORS[place],
      faults: this.faults().filter((fault) => fault.place === place),
    })).filter(({ faults }) => faults.length > 0),
  );

  constructor() {
    const element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    afterNextRender(() => element.querySelector('h2')?.focus({ preventScroll: true }));
    listenForClose(() => this.closed.emit(), inject(DestroyRef));
    afterRenderEffect(() => {
      const place = this.lines().length > 0 && this.place();
      if (place) element.querySelector(`#breaks-${place}`)?.scrollIntoView({ block: 'start' });
    });
  }

  protected choose(fault: FaultId): void {
    const first = this.first();
    if (!this.wantsTwo()) return this.break([fault]);
    if (first === fault) return this.first.set(undefined);
    if (first) return this.break([first, fault]);
    this.first.set(fault);
  }

  /** Without the live AI only what has a saved run can be chosen. */
  protected canChoose(fault: FaultId): boolean {
    const first = this.first();
    if (!this.wantsTwo()) return this.runs.canBreak([fault]);
    if (first) return first === fault || this.runs.canBreak([first, fault]);
    return this.faults().some(({ id }) => id !== fault && this.runs.canBreak([fault, id]));
  }

  private break(faults: FaultId[]): void {
    this.closed.emit();
    void this.visit.breakThese(faults);
  }

  protected switchTwo(): void {
    this.wantsTwo.update((wantsTwo) => !wantsTwo);
    this.first.set(undefined);
  }
}
