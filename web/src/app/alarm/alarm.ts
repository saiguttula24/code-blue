import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { HospitalLink } from '../hospital/hospital-link';
import { chooseReadable } from './readable';

/** Code blue: what people feel, and somebody is called. The words do not change any more while they are read. */
@Component({
  selector: 'app-alarm',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <h2>Code blue</h2>
    @for (alarm of alarms; track alarm) {
      <p class="felt">{{ alarm }}</p>
    }
    <p>An AI engineer is being called. It does not know what you did.</p>
  `,
  styleUrl: './alarm.css',
  host: { role: 'alert' },
})
export class AlarmSign {
  protected readonly alarms = chooseReadable(inject(HospitalLink).snapshot()?.alarms ?? []);
}
