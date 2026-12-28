import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import { Runs } from '../runs/runs';
import { type Ending, isRepaired, Visit } from '../visit/visit';
import { sayEnding } from './words';

/** The end of a case: repaired or not, and what can be done next */
@Component({
  selector: 'app-report',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="result">
      <h2 tabindex="-1" class="title">{{ headline().title }}</h2>
      <p class="text">{{ headline().text }}</p>
    </div>
    <div class="act">
      <button type="button" class="break" (click)="visit.surprise()">Break something else</button>
      <div class="others">
        @if (offer(); as offer) {
          <button type="button" class="quiet" (click)="visit.watch(offer.breaks)">
            {{ offer.words }}
          </button>
        }
        <button type="button" class="quiet" (click)="choose.emit()">Choose what breaks</button>
        @if (ending().report) {
          <a class="more" href="#case">Read what happened</a>
        }
      </div>
    </div>
  `,
  styleUrl: './report.css',
})
export class ReportHeadline {
  readonly ending = input.required<Ending>();
  readonly choose = output<void>();
  protected readonly visit = inject(Visit);
  private readonly runs = inject(Runs);
  protected readonly headline = computed(() => sayEnding(this.ending()));
  protected readonly isRepaired = computed(() => isRepaired(this.ending()));
  /** If it did not go well, there is something better to see. */
  protected readonly offer = computed(() => {
    const [{ because }, breaks] = [this.ending(), this.visit.breaks()];
    const good = this.runs.findGoodRun(breaks);
    if (because === 'declined' || because === 'unanswered')
      return { words: 'Play this run again and say yes', breaks };
    if (because === 'no-ai' && this.runs.hasSaved(breaks))
      return { words: 'Watch a saved run of the same break', breaks };
    return good && !this.isRepaired()
      ? { words: 'Watch a run that worked', breaks: good }
      : undefined;
  });
}
