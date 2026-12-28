import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { sayEntry } from '../case/entries';
import { sayEnding } from '../report/words';
import { Connection } from '../runs/connection';
import { Visit } from './visit';

/**
 * The case in single sentences, for everybody who listens and does not look. It stays at its place during the whole
 * visit, because many screen readers say nothing about a region that has just come into the page.
 */
@Component({
  selector: 'app-story',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `{{ words() }}`,
  host: { class: 'spoken', 'aria-live': 'polite' },
})
export class Story {
  private readonly visit = inject(Visit);
  private readonly isCutOff = inject(Connection).isLost;
  protected readonly words = computed(() => {
    const [ending, last] = [this.visit.ending(), this.visit.caseFile().entries.at(-1)];
    if (this.isCutOff()) return 'No connection. The engineer goes on when you are online again.';
    if (!ending) return last ? sayEntry(last) : '';
    const { title, text } = sayEnding(ending);
    return `${title} ${text}`;
  });
}
