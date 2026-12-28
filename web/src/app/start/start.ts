import { ChangeDetectionStrategy, Component, computed, inject, output } from '@angular/core';
import { HospitalLink } from '../hospital/hospital-link';
import { Runs } from '../runs/runs';
import { Visit } from '../visit/visit';

/** A hospital that works, and a button that ends this */
@Component({
  selector: 'app-start',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './start.html',
  styleUrl: './start.css',
})
export class Start {
  readonly choose = output<void>();
  protected readonly visit = inject(Visit);
  protected readonly cannotRun = inject(HospitalLink).hasBrokenDown;
  private readonly status = inject(Runs).status;

  /** What all visitors have done so far. It says nothing as long as nobody was here. */
  protected readonly soFar = computed(() => {
    const { broken = 0, repaired = 0 } = this.status() ?? {};
    return broken > 1
      ? `Broken ${broken.toLocaleString('en')} times, repaired ${repaired.toLocaleString('en')} times.`
      : '';
  });
}
