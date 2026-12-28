import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { Visit } from '../visit/visit';

const LONGEST = 160;

/** A stranger can write to the engineer: what is typed at the kiosk ends up in a log that the AI reads. */
@Component({
  selector: 'app-kiosk',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './kiosk.html',
  styleUrl: './kiosk.css',
})
export class Kiosk {
  protected readonly message = inject(Visit).message;
  protected readonly longest = LONGEST;
}
