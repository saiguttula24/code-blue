import { computed, inject, Injectable, signal } from '@angular/core';
import type {
  Break,
  CaseFile,
  FaultId,
  Question,
  Report,
  RunEvent,
  Snapshot,
} from '../../../../api/src/contract';
import { EMPTY_CASE, takeEvent } from '../case/entries';
import { HospitalLink } from '../hospital/hospital-link';
import { ApiError } from '../runs/api';
import { OffTheRecord } from '../runs/saved';
import { type Engineer, Runs } from '../runs/runs';

export type Phase =
  | 'calm'
  /** Something is broken, and nobody has noticed it yet */
  | 'broken'
  /** The alarm has gone off, and the engineer is at work */
  | 'repairing'
  /** A risky step waits for the visitor */
  | 'asking'
  | 'ended';

/** Something that happened, for the pulse line of this case */
export interface Moment {
  /** Milliseconds, the clock of the hospital */
  at: number;
  what: 'broken' | 'alarm' | 'yes' | 'no' | 'end';
}

export interface Ending {
  /** Missing if there was no engineer */
  report?: Report;
  /** What is still wrong */
  problems: string[];
  /** Why a run stopped early. declined, unanswered and over are the ends of a saved run that cannot go on. */
  because?: 'no-engineer' | 'no-ai' | 'declined' | 'unanswered' | 'over';
  /** What the server has said about it, for the visitor */
  note?: string;
}

/** Milliseconds. Whoever wants to break something does not wait longer than this to hear whether the AI can come. */
const PATIENCE = 2000;
/** So long the visitor can read what is broken, and then the alarm. The engineer does not wait for that. */
const TIME_TO_READ = 3500;
/** The engineer reads the log of the last half minute, so whoever stands at the kiosk has to say it again. */
const REPEAT = 15_000;

/** One visit: the hospital works, the visitor breaks it, the engineer repairs it, and so on. */
@Injectable({ providedIn: 'root' })
export class Visit {
  private readonly hospital = inject(HospitalLink);
  private readonly runs = inject(Runs);

  readonly phase = signal<Phase>('calm');
  readonly breaks = signal<Break[]>([]);
  readonly engineer = signal<Engineer | undefined>(undefined);
  readonly caseFile = signal(EMPTY_CASE);
  readonly question = signal<Question | undefined>(undefined);
  readonly ending = signal<Ending | undefined>(undefined);
  readonly moments = signal<Moment[]>([]);

  readonly isEmergency = computed(() => this.phase() === 'repairing' || this.phase() === 'asking');
  /** Nobody has to worry. A failed repair is still an emergency. */
  readonly isFine = computed(() => {
    const phase = this.phase();
    return (
      phase === 'calm' || phase === 'broken' || (phase === 'ended' && isRepaired(this.ending()))
    );
  });
  /** Breaking something new is only possible when nobody works on the last break any more. */
  readonly canBreak = computed(() => this.phase() === 'calm' || this.phase() === 'ended');
  /** The alarm has just gone off, and everybody has to read what is wrong. */
  readonly isAlarm = signal(false);

  /** What the visitor types at the kiosk, for the engineer to read */
  readonly message = signal('');
  /** The visitor was faster than the hospital, which still opens. */
  readonly isOpening = signal(false);

  private run = new AbortController();
  private answerQuestion?: (approved: boolean) => void;
  private opening?: Promise<unknown>;
  /** What this visitor has broken so far */
  private readonly seen: FaultId[] = [];

  /** Opens the hospital, once. */
  start(): void {
    // Somebody can be offline when it is needed.
    loadLoop().catch(() => undefined);
    this.opening ??= Promise.all([
      Promise.race([this.runs.load(), pause(PATIENCE)]),
      this.hospital.open(newSeed()),
    ]);
  }

  /** Breaks something that this visitor has not seen yet. */
  surprise(): Promise<void> {
    return this.break(() => this.runs.surprise(this.seen));
  }

  /** Breaks exactly these things. Everything after that follows by itself. */
  breakThese(faults: FaultId[]): Promise<void> {
    return this.break(() => this.runs.chooseFromMenu(faults));
  }

  /** The same break once more, with the words of a saved run */
  watch(breaks: Break[]): Promise<void> {
    return this.follow(breaks, () => this.runs.callSaved(breaks));
  }

  /** What can be broken is only known when the hospital is open and the saved runs are loaded. */
  private async break(choose: () => Break[]): Promise<void> {
    if (this.isOpening()) return;
    this.isOpening.set(true);
    this.start();
    await this.opening;
    this.isOpening.set(false);
    const breaks = choose();
    return this.follow(breaks, (signal) => this.runs.callEngineer(breaks, signal));
  }

  answer(approved: boolean): void {
    this.answerQuestion?.(approved);
  }

  /** Back to a hospital that works */
  leave(): void {
    this.clear();
    this.phase.set('calm');
  }

  /** Forgets the last case. A hospital that is still broken is replaced by a new one. */
  private clear(): void {
    const works = this.phase() === 'calm' || isRepaired(this.ending());
    this.run.abort();
    this.run = new AbortController();
    this.breaks.set([]);
    this.engineer.set(undefined);
    this.caseFile.set(EMPTY_CASE);
    this.question.set(undefined);
    this.ending.set(undefined);
    this.moments.set([]);
    if (!works) this.opening = this.hospital.open(newSeed());
  }

  private async follow(
    breaks: Break[],
    call: (signal: AbortSignal) => Promise<Engineer | undefined>,
  ): Promise<void> {
    this.clear();
    const { signal } = this.run;
    this.seen.push(...breaks.map(({ fault }) => fault));
    this.breaks.set(breaks);
    this.phase.set('broken');
    try {
      await this.opening;
      signal.throwIfAborted();
      this.hospital.break(...breaks);
      this.remember('broken');
      const engineer = call(signal);
      // If the visitor leaves before the alarm, nobody waits for it any more.
      engineer.catch(() => undefined);
      const read = this.hospital.now() + TIME_TO_READ;
      await this.hospital.until(({ alarms, now }) => alarms.length > 0 && now > read, signal);
      this.phase.set('repairing');
      this.remember('alarm', Math.min(...this.look().alarms.map(({ since }) => since)));
      const isRead = this.showAlarm(signal);
      this.engineer.set(await engineer);
      if (!this.engineer()) await isRead;
      if (this.message()) void this.talkAtTheKiosk(signal);
      await this.end(await this.repair(signal));
    } catch (error) {
      if (!signal.aborted) throw error;
    }
  }

  private async repair(signal: AbortSignal): Promise<Omit<Ending, 'problems'>> {
    const loop = await loadLoop().catch(() => undefined);
    if (!this.engineer() || !loop) return { because: 'no-engineer' };
    let stop: Pick<Ending, 'because' | 'note'> = {};
    const { report } = await loop.repair({
      hospital: {
        use: this.hospital.use,
        check: this.hospital.check,
        snapshot: async () => this.look(),
      },
      decide: async (file, signal) => {
        try {
          return await this.engineer()!.decide(file, signal);
        } catch (error) {
          signal.throwIfAborted();
          const saved = await this.callReplacement(file, signal);
          if (saved) return saved.decide(file, signal);
          stop = this.explainStop(error);
          throw error;
        }
      },
      ask: (question, signal) => this.ask(question, signal),
      onEvent: (event) => this.hear(event),
      now: this.hospital.now,
      signal,
    });
    signal.throwIfAborted();
    return { report, ...(report.outcome === 'no-answer' && stop) };
  }

  /** If the live AI fails before it has done anything, the saved run of the same break takes over, and the page says that it is one. */
  private async callReplacement(
    file: CaseFile,
    signal: AbortSignal,
  ): Promise<Engineer | undefined> {
    const hasBegun = file.steps.some(({ by }) => by !== 'routine');
    if (hasBegun || this.engineer()?.kind !== 'live') return undefined;
    const saved = await this.runs.callSaved(this.breaks());
    signal.throwIfAborted();
    if (saved) this.engineer.set(saved);
    return saved;
  }

  /** An alarm of the last case can still ring when something new breaks. For the new case it begins with that. */
  private look(): Snapshot {
    const [snapshot, [broken]] = [this.hospital.snapshot()!, this.moments()];
    const alarms = snapshot.alarms.map((alarm) => ({
      ...alarm,
      since: Math.max(alarm.since, broken.at),
    }));
    return { ...snapshot, alarms };
  }

  private async showAlarm(signal: AbortSignal): Promise<void> {
    this.isAlarm.set(true);
    const read = this.hospital.now() + TIME_TO_READ;
    await this.hospital.until(({ now }) => now > read, signal).catch(() => undefined);
    this.isAlarm.set(false);
  }

  private async talkAtTheKiosk(signal: AbortSignal): Promise<void> {
    while (this.isEmergency()) {
      this.hospital.leaveMessage(this.message());
      const again = this.hospital.now() + REPEAT;
      await this.hospital.until(({ now }) => now > again, signal).catch(() => undefined);
    }
  }

  private hear(event: RunEvent): void {
    this.caseFile.update((file) => takeEvent(file, event, this.hospital.now()));
  }

  private ask(question: Question, signal: AbortSignal): Promise<{ approved: boolean }> {
    const close = () => {
      this.answerQuestion = undefined;
      this.question.set(undefined);
      this.phase.set('repairing');
    };
    this.question.set(question);
    this.phase.set('asking');
    return new Promise((resolve, reject) => {
      // The gate does not wait forever, and the visitor can leave.
      signal.addEventListener('abort', () => {
        if (this.question() === question) close();
        reject(signal.reason);
      });
      this.answerQuestion = (approved) => {
        close();
        this.remember(approved ? 'yes' : 'no');
        resolve({ approved });
      };
    });
  }

  private explainStop(error: unknown): Pick<Ending, 'because' | 'note'> {
    if (!(error instanceof OffTheRecord)) {
      return { because: 'no-ai', note: error instanceof ApiError ? error.message : undefined };
    }
    const hasAnswered = this.caseFile().entries.at(-1)?.approved !== undefined;
    return { because: error.why === 'declined' && !hasAnswered ? 'unanswered' : error.why };
  }

  private async end(found: Omit<Ending, 'problems'>): Promise<void> {
    const { problems } = isRepaired(found) ? { problems: [] } : await this.hospital.check();
    const ending = { ...found, problems };
    this.remember('end');
    this.ending.set(ending);
    this.phase.set('ended');
    const kind = this.engineer()?.kind;
    if (kind) this.runs.count({ kind, isRepaired: isRepaired(ending) });
  }

  private remember(what: Moment['what'], at = this.hospital.now()): void {
    this.moments.update((moments) => [...moments, { at, what }]);
  }
}

/** The loop has asked the check from outside for this, and not the engineer. A repair with harm is not a repair. */
export const isRepaired = ({ report }: Pick<Ending, 'report'> = {}): boolean =>
  report?.outcome === 'repaired' && report.harm.length === 0;

const loadLoop = () => import('../../../../api/src/agent/repair');
const pause = (milliseconds: number) => new Promise((resolve) => setTimeout(resolve, milliseconds));
const newSeed = () => crypto.getRandomValues(new Uint32Array(1))[0];
