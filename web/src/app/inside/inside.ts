import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  signal,
  untracked,
} from '@angular/core';
import type { LogLine, ServiceName, ServiceView } from '../../../../api/src/contract';
import { TOOLS } from '../../../../api/src/agent/tools';
import { Reading } from '../case/reading';
import { HospitalLink } from '../hospital/hospital-link';
import { Comparison } from '../measured/comparison';
import { Runs } from '../runs/runs';
import { Lead } from './lead';
import { ProgramHeart } from './program-heart';

const CODE = 'https://github.com/saiguttula24/code-blue/tree/main/';

/** For the people who want to know how it works, and to look into the running programs themselves */
@Component({
  selector: 'app-inside',
  imports: [Comparison, Lead, Reading],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './inside.html',
  styleUrl: './inside.css',
})
export class Inside {
  private readonly hospital = inject(HospitalLink);
  private readonly runs = inject(Runs);
  /** Measured numbers for the claims in the texts. Without them the comparison stays away. */
  protected readonly comparisons = computed(() => this.runs.measuring()?.comparisons);
  protected readonly left = this.runs.left;
  protected readonly code = CODE;
  protected readonly instructions = signal('');
  protected readonly open = signal<ServiceName | undefined>(undefined);
  protected readonly details = this.hospital.details;
  protected readonly looks = countTools('look');
  protected readonly repairs = countTools('repair');
  protected readonly views = computed(
    () => new Map(this.hospital.snapshot()?.services.map((view) => [view.name, view])),
  );
  protected readonly programs = computed(() =>
    this.hospital.programs().map((program) => ({ ...program, heart: new ProgramHeart() })),
  );

  constructor() {
    effect(() => {
      const now = this.hospital.snapshot()?.now;
      if (now === undefined) return;
      const views = untracked(this.views);
      for (const { name, heart } of untracked(this.programs)) heart.listen(now, views.get(name)!);
    });
  }

  /** Only a few people want to read them, so they come later. */
  protected async loadInstructions(): Promise<void> {
    const loaded = await import('../../../../api/src/agent/prompt').catch(() => undefined);
    this.instructions.set(loaded?.PROMPT.instructions ?? 'It could not be loaded. Are you online?');
  }

  protected toggle(name: ServiceName): void {
    const next = this.open() === name ? undefined : name;
    this.open.set(next);
    this.hospital.look(next);
  }

  protected sayState({ state, requests, errors }: ServiceView): string {
    if (state !== 'running') return state;
    const failed = Math.round(errors * 100);
    return failed > 0 ? `${failed}% fail` : `${Math.round(requests)} a second`;
  }

  protected newestFirst = (log: LogLine[]): LogLine[] => log.toReversed();

  /** 1:07 for the 67th second */
  protected sayTime({ at }: LogLine): string {
    const seconds = Math.floor(at / 1000);
    return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
  }
}

const countTools = (kind: 'look' | 'repair'): number =>
  Object.values(TOOLS).filter((tool) => tool.kind === kind).length;
