import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { sayCall } from '../../../../api/src/agent/words';
import { Certainty } from './certainty';
import { type Entry, isRoutine, sayEffect, sayVerdict } from './entries';
import { Reading } from './reading';

/** The thoughts of the engineer along the thread: what it learned, what it suspects and how sure it is, and what it does */
@Component({
  selector: 'app-steps',
  imports: [Certainty, Reading],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './steps.html',
  styleUrl: './steps.css',
})
export class Steps {
  readonly entries = input.required<Entry[]>();
  protected readonly sayCall = sayCall;
  protected readonly sayEffect = sayEffect;
  protected readonly sayVerdict = sayVerdict;

  /** The routine at the beginning is one event for people, with everything that was read. */
  protected readonly arrival = computed(() => {
    const routine = this.entries().filter(isRoutine);
    return (
      routine.length > 0 && { read: routine.flatMap(({ step }) => step?.result ?? []).join('\n') }
    );
  });
  protected readonly thoughts = computed(() => this.entries().filter((entry) => !isRoutine(entry)));

  /** The same suspicion twice in a row is written once. */
  protected isNew(index: number): boolean {
    const [entry, before] = [this.thoughts()[index], this.thoughts()[index - 1]];
    return entry.decision.suspect !== before?.decision.suspect;
  }
}
