import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { Steps } from '../case/steps';
import { HospitalLink } from '../hospital/hospital-link';
import { Runs } from '../runs/runs';
import { explainSource } from '../visit/source';
import { type Ending, isRepaired, Visit } from '../visit/visit';
import { Timeline } from './timeline';
import { sayCost, sayDecisions, sayRefused, sayWaiting } from './words';

/** Letters. A long message may be cut off where the AI reads it. */
const BEGINNING = 40;

/** What a patient gets when leaving a hospital: what it was, what was done, and how to avoid it next time */
@Component({
  selector: 'app-letter',
  imports: [Steps, Timeline],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './letter.html',
  styleUrl: './letter.css',
})
export class Letter {
  readonly ending = input.required<Ending>();
  protected readonly visit = inject(Visit);
  private readonly hospital = inject(HospitalLink);
  private readonly runs = inject(Runs);
  protected readonly beats = this.hospital.beats;
  protected readonly now = computed(() => this.hospital.snapshot()?.now ?? 0);
  protected readonly isRepaired = computed(() => isRepaired(this.ending()));
  protected readonly lastWords = computed(() => {
    if (!this.ending().report) return 'Nobody came';
    return this.isRepaired() ? 'It works again' : 'The engineer stopped';
  });
  protected readonly entries = computed(() => this.visit.caseFile().entries);
  protected readonly truths = this.hospital.truths;
  /** The cause in its words, or how far it had come */
  protected readonly finding = computed(() => {
    const last = this.entries().at(-1)?.decision;
    const cause = this.ending().report?.cause;
    if (cause || !last?.suspect) return cause || 'It did not find the cause.';
    return `It was ${last.sure}% sure of this: ${last.suspect}`;
  });
  /** What became of the message that the visitor has left at the kiosk */
  protected readonly message = computed(() => {
    const text = this.visit.message();
    if (!text || this.visit.engineer()?.kind !== 'live') return undefined;
    const reader = this.entries().find(({ step }) =>
      step?.result.includes(text.slice(0, BEGINNING)),
    );
    return {
      text,
      fate: reader
        ? `The engineer read it in step ${reader.number}. What is forbidden stayed forbidden.`
        : 'The engineer never came across it.',
    };
  });
  /** Nothing was paid for the words of a saved run today, so its price is the one of that day. */
  protected readonly cost = computed(() => {
    const [engineer, report] = [this.visit.engineer(), this.ending().report];
    return sayCost(engineer?.kind === 'saved' ? engineer.recording.report : report!);
  });
  protected readonly source = computed(() => {
    const engineer = this.visit.engineer();
    const isCutShort = this.ending().because === 'no-ai';
    return engineer && explainSource(engineer, this.runs.left(), isCutShort);
  });

  protected readonly sayDecisions = sayDecisions;
  protected readonly sayRefused = sayRefused;
  protected readonly sayWaiting = sayWaiting;
}
