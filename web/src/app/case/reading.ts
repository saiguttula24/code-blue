import {
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { cutAtNames, Printed } from './printed';

/** Exactly what the AI got to read. Names of patients were hidden before it did. */
@Component({
  selector: 'app-reading',
  imports: [Printed],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <button type="button" class="quiet" [attr.aria-expanded]="isOpen()" (click)="toggle()">
      {{ label() }}
    </button>
    @if (isOpen()) {
      <div #sheet class="sheet" role="group" [attr.aria-label]="label()">
        @for (line of lines(); track $index) {
          <app-printed [line]="line" />
        }
      </div>
      @if (hasNames()) {
        <p class="note">The black bars were names of patients. The AI never got them.</p>
      }
    }
  `,
  styleUrl: './reading.css',
})
export class Reading {
  readonly text = input.required<string>();
  readonly label = input('What the AI read');
  readonly opened = output<void>();
  protected readonly isOpen = signal(false);
  protected readonly lines = computed(() => this.text().split('\n'));
  protected readonly hasNames = computed(() =>
    cutAtNames(this.text()).some(({ isHidden }) => isHidden),
  );
  private readonly sheet = viewChild<ElementRef<HTMLElement>>('sheet');

  constructor() {
    afterRenderEffect(() => this.sheet()?.nativeElement.scrollIntoView({ block: 'nearest' }));
  }

  protected toggle(): void {
    this.isOpen.update((isOpen) => !isOpen);
    if (this.isOpen()) this.opened.emit();
  }
}
