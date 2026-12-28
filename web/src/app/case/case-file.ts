import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { findUnusual } from '../../../../api/src/agent/unusual';
import { Visit } from '../visit/visit';
import { isRoutine } from './entries';
import { Follow } from './follow';
import { Steps } from './steps';
import { Thinking } from './thinking';

/** The case file while the engineer writes it. The line of the pulse is its thread. */
@Component({
  selector: 'app-case-file',
  imports: [Follow, Steps, Thinking],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './case-file.html',
  styleUrl: './case-file.css',
})
export class CaseFile {
  protected readonly visit = inject(Visit);
  private readonly last = computed(() => this.visit.caseFile().entries.at(-1));
  protected readonly suspicion = computed(() => this.last()?.decision.suspect);
  /** The strangest line that it has just read. The routine at the beginning is one look for people. */
  protected readonly evidence = computed(() => {
    const [entries, last] = [this.visit.caseFile().entries, this.last()];
    const news = last && isRoutine(last) ? entries.filter(isRoutine) : [last];
    return findUnusual(news.map((entry) => entry?.step?.result ?? '').join('\n'))[0];
  });
}
