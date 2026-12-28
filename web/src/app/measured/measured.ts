import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import type { Break, Measuring, Result } from '../../../../api/src/contract';
import { HospitalLink } from '../hospital/hospital-link';
import { sayPrice } from '../report/words';
import { wasRepaired } from '../runs/saved';
import { nameModels } from '../words';
import { drawSmallPulse, HEIGHT, type SmallPulse, WIDTH } from './small-pulse';

interface Run {
  id: string;
  breaks: Break[];
  words: string;
  engineer: SmallPulse;
  script: SmallPulse;
  scriptWords: string;
}

interface Group {
  name: string;
  runs: Run[];
}

const startSmall = (text: string) => text.charAt(0).toLowerCase() + text.slice(1);
const sayRun = (isRepaired: boolean, seconds: number) =>
  isRepaired ? `repaired after ${seconds} seconds` : 'not repaired';

/** Seconds on every line. The longest repair still has some heartbeat behind it. */
const SHORTEST = 60;
const roundUp = (seconds: number) => Math.max(SHORTEST, Math.ceil((seconds + 10) / 30) * 30);

/** The numbers behind the promise: every measured run as a pulse that comes back or stays flat */
@Component({
  selector: 'app-measured',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './measured.html',
  styleUrl: './measured.css',
})
export class Measured {
  readonly measuring = input.required<Measuring>();
  readonly watched = output<Break[]>();

  protected readonly box = `0 0 ${WIDTH} ${HEIGHT}`;
  protected readonly model = computed(() => nameModels(this.measuring().model));
  protected readonly total = computed(() => this.measuring().results.length);
  protected readonly byEngineer = computed(
    () => this.measuring().results.filter(wasRepaired).length,
  );
  protected readonly byScript = computed(
    () => this.measuring().script.filter(({ isRepaired }) => isRepaired).length,
  );
  protected readonly date = computed(() =>
    new Date(this.measuring().date).toLocaleDateString('en-GB', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    }),
  );
  /** Half of the repairs were done in this time. */
  protected readonly halfTime = computed(() => {
    const seconds = this.repaired().map(({ report }) => report.seconds);
    return seconds.sort((one, other) => one - other)[Math.ceil(seconds.length / 2) - 1];
  });
  protected readonly price = computed(() => {
    const units = this.measuring().results.map(({ report }) => report.units);
    return sayPrice(units.reduce((sum, one) => sum + one, 0) / units.length);
  });

  protected readonly groups = computed<Group[]>(() => {
    const groups = new Map<string, Run[]>();
    for (const result of this.measuring().results) {
      const name = this.nameOf(result.breaks);
      groups.set(name, [...(groups.get(name) ?? []), this.drawRun(result)]);
    }
    return [...groups].map(([name, runs]) => ({ name, runs }));
  });

  private readonly faults = inject(HospitalLink).faults;
  private readonly titles = computed(
    () => new Map(this.faults().map(({ id, title }) => [id, title])),
  );
  private readonly repaired = computed(() => this.measuring().results.filter(wasRepaired));
  private readonly longest = computed(() =>
    roundUp(Math.max(...this.repaired().map(({ report }) => report.seconds))),
  );

  /** 'Fill the disk, and set a clock wrong' */
  private nameOf(breaks: Break[]): string {
    const titles = breaks.map(({ fault }) => this.titles().get(fault) ?? '');
    return titles.map((title, index) => (index === 0 ? title : startSmall(title))).join(', and ');
  }

  private drawRun(result: Result): Run {
    const { id, breaks, report } = result;
    const script = this.measuring().script.find((one) => one.id === id);
    const longest = this.longest();
    return {
      id,
      breaks,
      words: sayRun(wasRepaired(result), report.seconds),
      engineer: drawSmallPulse(wasRepaired(result) ? report.seconds : undefined, longest),
      script: drawSmallPulse(script?.isRepaired ? script.seconds : undefined, longest),
      scriptWords: sayRun(!!script?.isRepaired, script?.seconds ?? 0),
    };
  }
}
