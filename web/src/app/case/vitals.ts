import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { HospitalLink } from '../hospital/hospital-link';
import { Visit } from '../visit/visit';

/** What the big numbers next to a heart monitor are for: one look, and everybody knows how bad it is. */
@Component({
  selector: 'app-vitals',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <p>
      <strong>{{ waiting() }}</strong> {{ waiting() === 1 ? 'person waits' : 'people wait' }}
    </p>
    <p>
      <strong>{{ seconds() }}</strong> s since the alarm
    </p>
  `,
  styleUrl: './vitals.css',
})
export class Vitals {
  private readonly hospital = inject(HospitalLink);
  private readonly moments = inject(Visit).moments;
  protected readonly waiting = this.hospital.waiting;
  protected readonly seconds = computed(() => {
    const alarm = this.moments().find(({ what }) => what === 'alarm')?.at ?? 0;
    return Math.max(0, Math.floor(((this.hospital.snapshot()?.now ?? alarm) - alarm) / 1000));
  });
}
