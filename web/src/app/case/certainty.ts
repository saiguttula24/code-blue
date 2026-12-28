import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

/** Large squares of the paper from the thread to 100 percent */
const SQUARES = 10;

/**
 * How sure the engineer is, as a beat of the line that runs along the case file. The paper is the scale:
 * every large square is ten percent.
 */
@Component({
  selector: 'app-certainty',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <svg viewBox="0 0 10 1.2" preserveAspectRatio="none" aria-hidden="true">
      <path [attr.d]="beat()" vector-effect="non-scaling-stroke" />
    </svg>
    <span class="number" [style.--at]="squares()">{{ sure() }}% sure</span>
  `,
  styleUrl: './certainty.css',
})
export class Certainty {
  readonly sure = input.required<number>();
  protected readonly squares = computed(() => (this.sure() / 100) * SQUARES);
  protected readonly beat = computed(
    () => `M0 0V.36L-.09 .44L${this.squares()} .6L-.13 .76L0 .86V1.2`,
  );
}
