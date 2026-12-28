import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import type { Question } from '../../../../api/src/contract';
import { people } from '../words';

/** Milliseconds. A click that was meant for something else must not answer the question that has just appeared. */
const SAFE = 700;

/** The engineer stands in front of something risky, and everything waits for the visitor. */
@Component({
  selector: 'app-question',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './question.html',
  styleUrl: './question.css',
  host: {
    role: 'alertdialog',
    'aria-labelledby': 'question',
    'aria-describedby': 'question-more',
    '(pointerdown)': 'press()',
    '(keydown)': 'press($event)',
  },
})
export class QuestionSign {
  readonly question = input.required<Question>();
  readonly waiting = input.required<number>();
  readonly answered = output<boolean>();

  protected readonly people = people;
  protected readonly isSafe = signal(false);
  private readonly heading = viewChild.required<ElementRef<HTMLElement>>('heading');
  private wasSafe = false;

  constructor() {
    const timer = setTimeout(() => this.isSafe.set(true), SAFE);
    inject(DestroyRef).onDestroy(() => clearTimeout(timer));
    const element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    const before = window.scrollY;
    afterNextRender(() => {
      element.scrollIntoView({ block: 'nearest' });
      this.heading().nativeElement.focus({ preventScroll: true });
    });
    inject(DestroyRef).onDestroy(() => window.scrollTo({ top: before }));
  }

  /** Only a press that begins when the question can be read counts. */
  protected press(event?: KeyboardEvent): void {
    this.wasSafe = this.isSafe() && !event?.repeat;
  }

  protected answer(approved: boolean): void {
    if (this.wasSafe) this.answered.emit(approved);
  }
}
