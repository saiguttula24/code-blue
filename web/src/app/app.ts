import {
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  computed,
  DOCUMENT,
  effect,
  ElementRef,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import type { Break, Place } from '../../../api/src/contract';
import { AlarmSign } from './alarm/alarm';
import { Deed } from './alarm/deed';
import { Anchor } from './anchor';
import { Breaks } from './breaks/breaks';
import { CaseFile } from './case/case-file';
import { Vitals } from './case/vitals';
import { HospitalLink } from './hospital/hospital-link';
import { Inside } from './inside/inside';
import { Measured } from './measured/measured';
import { Model } from './model/model';
import { PulseLine } from './pulse/pulse-line';
import { QuestionSign } from './question/question';
import { Letter } from './report/letter';
import { ReportHeadline } from './report/report';
import { Runs } from './runs/runs';
import { Start } from './start/start';
import { saySource } from './visit/source';
import { Story } from './visit/story';
import { holdWhile, turnWith } from './visit/turn';
import { Visit } from './visit/visit';

const TITLE = document.title;

const SCENE_NAMES = {
  calm: 'The hospital works',
  choosing: 'What can be broken',
  broken: 'Something is broken',
  alarm: 'Code blue',
  repairing: 'The case file of the engineer',
  asking: 'The engineer asks you',
  ended: 'The end of the case',
};

@Component({
  selector: 'app-root',
  imports: [
    AlarmSign,
    Anchor,
    Breaks,
    CaseFile,
    Deed,
    Inside,
    Letter,
    Measured,
    Model,
    PulseLine,
    QuestionSign,
    ReportHeadline,
    Start,
    Story,
    Vitals,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './app.html',
  styleUrl: './app.css',
})
export class App {
  protected readonly visit = inject(Visit);
  protected readonly runs = inject(Runs);
  protected readonly hospital = inject(HospitalLink);

  protected readonly isChoosing = signal(false);
  /** The place that was tapped in the model, and the one that the visitor points at in the list */
  protected readonly tapped = signal<Place | undefined>(undefined);
  protected readonly pointed = signal<Place | undefined>(undefined);

  /** What the first screen shows. Every scene has a composition of its own. */
  protected readonly scene = turnWith(
    computed<keyof typeof SCENE_NAMES>(() => {
      const phase = this.visit.phase();
      if (this.isChoosing() && this.visit.canBreak()) return 'choosing';
      return phase === 'repairing' && this.visit.isAlarm() ? 'alarm' : phase;
    }),
  );
  protected readonly sceneName = computed(() => SCENE_NAMES[this.scene()]);
  protected readonly question = holdWhile(() => this.scene() === 'asking', this.visit.question);
  protected readonly ending = holdWhile(() => this.scene() === 'ended', this.visit.ending);
  protected readonly source = computed(() => {
    const engineer = this.visit.engineer();
    return engineer && saySource(engineer);
  });
  /** A case is open, and the line is tied to it. */
  protected readonly isCase = computed(
    () => this.scene() === 'repairing' || this.scene() === 'asking',
  );

  private readonly start = viewChild.required<ElementRef<HTMLElement>>('start');
  private readonly page = inject(DOCUMENT);

  constructor() {
    const { page } = this;
    effect(() => page.documentElement.classList.toggle('emergency', !this.visit.isFine()));
    effect(() => {
      const news = this.visit.phase() === 'asking' ? 'The engineer asks you' : 'Code blue';
      page.title = this.visit.isFine() ? TITLE : news;
    });
    // The button that was pressed is gone in the next scene. Whoever uses the keyboard goes on from its beginning.
    let last = this.scene();
    afterRenderEffect(() => {
      const isNew = this.scene() !== last;
      last = this.scene();
      if (isNew && page.activeElement === page.body) {
        this.start().nativeElement.focus({ preventScroll: true });
      }
    });
    // What follows after a click happens at the top of the page.
    afterRenderEffect(() => {
      if (this.visit.phase() === 'broken' || this.isChoosing())
        window.scrollTo({ top: 0, behavior: 'instant' });
    });
  }

  protected openList(place?: Place): void {
    this.tapped.set(place);
    this.isChoosing.set(true);
  }

  /** A measured run is played in the hospital at the top of the page, and whoever has chosen it goes there as well. */
  protected watch(breaks: Break[]): void {
    (this.page.activeElement as HTMLElement).blur();
    this.closeList();
    void this.visit.watch(breaks);
  }

  protected closeList(): void {
    this.isChoosing.set(false);
    this.pointed.set(undefined);
  }
}
