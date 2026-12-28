import { computed, inject, Injectable, signal } from '@angular/core';
import type {
  Break,
  Decide,
  Decided,
  FaultId,
  Measuring,
  Outcome,
  Recording,
  Status,
  StepRequest,
} from '../../../../api/src/contract';
import { HospitalLink } from '../hospital/hospital-link';
import { Api, ApiError } from './api';
import { Connection } from './connection';
import { findGoodRun, findSaved, loadRecording, loadRun, playAgain } from './saved';
import { chooseForVisitor, chooseFromMenu, type Possible, waysToBreak } from './ways';

/** Who decides in a run: the AI, right now, or the words of an earlier run */
export type Engineer =
  { kind: 'live'; decide: Decide } | { kind: 'saved'; decide: Decide; recording: Recording };

/** Knows whether the AI can work right now, and which runs are saved. */
@Injectable({ providedIn: 'root' })
export class Runs {
  private readonly api = inject(Api);
  private readonly connection = inject(Connection);
  private readonly faults = inject(HospitalLink).faults;

  readonly status = signal<Status | undefined>(undefined);
  readonly measuring = signal<Measuring | undefined>(undefined);
  /** Live runs that this visitor can still have today */
  readonly left = computed(() => {
    const status = this.status();
    return status?.available ? status.left : 0;
  });
  readonly isLive = computed(() => this.left() > 0);
  private readonly results = computed(() => this.measuring()?.results ?? []);
  private readonly possible = computed<Possible>(() => ({
    faults: this.faults(),
    results: this.results(),
    isLive: this.isLive(),
  }));

  /** Both can be missing, and the page still works. */
  async load(): Promise<void> {
    await Promise.all([
      this.api.getStatus().then(
        (status) => this.status.set(status),
        () => undefined,
      ),
      loadRun<Measuring>('measuring.json').then(
        (file) => this.measuring.set(file),
        () => undefined,
      ),
    ]);
  }

  canBreak = (faults: FaultId[]): boolean => waysToBreak(faults, this.possible()).length > 0;
  chooseFromMenu = (faults: FaultId[]): Break[] => chooseFromMenu(faults, this.possible());
  surprise = (seen: FaultId[]): Break[] => chooseForVisitor(seen, this.possible());
  hasSaved = (breaks: Break[]): boolean => !!findSaved(this.results(), breaks);
  findGoodRun = (breaks: Break[]): Break[] | undefined =>
    findGoodRun(this.results(), breaks)?.breaks;

  /** The live AI if it is available, else the saved run of the same break */
  async callEngineer(breaks: Break[], signal: AbortSignal): Promise<Engineer | undefined> {
    return (this.isLive() && (await this.callLive(signal))) || this.callSaved(breaks);
  }

  async callSaved(breaks: Break[]): Promise<Engineer | undefined> {
    const saved = findSaved(this.results(), breaks);
    if (!saved) return undefined;
    const recording = await loadRecording(saved.id).catch(() => undefined);
    return recording && { kind: 'saved', recording, decide: playAgain(recording) };
  }

  private async callLive(signal: AbortSignal): Promise<Engineer | undefined> {
    try {
      const { pass, left } = await this.api.startRun(signal);
      this.status.update((status) => status && { ...status, left });
      return { kind: 'live', decide: (file, signal) => this.decide({ pass, file }, signal) };
    } catch (error) {
      signal.throwIfAborted();
      if (error instanceof ApiError && error.reason !== 'failed') this.goOnWithoutAi();
      return undefined;
    }
  }

  /** The loop asks again when this fails, so a connection that breaks off for a moment does not end a run. */
  private async decide(request: StepRequest, signal: AbortSignal): Promise<Decided> {
    await this.connection.wait(signal);
    try {
      return await this.api.decide(request, signal);
    } catch (error) {
      if (error instanceof ApiError && error.reason === 'used-up') this.goOnWithoutAi();
      throw error;
    }
  }

  /** From now on only what has a saved run can be broken. */
  private goOnWithoutAi(): void {
    this.status.update((status) => status && { ...status, available: false });
  }

  count = (outcome: Outcome): void => this.api.count(outcome);
}
