import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import type { Break } from '../../../../api/src/contract';
import { HospitalLink } from '../hospital/hospital-link';

/** The moment after the visitor has broken something: it is done, and nobody knows it yet. */
@Component({
  selector: 'app-deed',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @for (fault of faults(); track fault.id) {
      <h2>{{ fault.title }}</h2>
    }
    <p class="done">Done.</p>
    @for (fault of faults(); track fault.id) {
      <p>{{ fault.about }}</p>
    }
    <p>Nobody has noticed it yet. Watch the waiting room and the line.</p>
  `,
  styleUrl: './deed.css',
})
export class Deed {
  readonly breaks = input.required<Break[]>();
  private readonly all = inject(HospitalLink).faults;
  protected readonly faults = computed(() =>
    this.breaks().flatMap(({ fault }) => this.all().find(({ id }) => id === fault) ?? []),
  );
}
