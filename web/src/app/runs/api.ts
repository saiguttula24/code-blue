import { Injectable } from '@angular/core';
import type {
  Decided,
  NewRun,
  Outcome,
  Problem,
  Status,
  StepRequest,
} from '../../../../api/src/contract';

const NO_ANSWER = 'The server with the AI does not answer.';
/** Milliseconds. A model that takes longer will not answer any more. */
const PATIENCE = 40_000;

/** Its message is written for the visitor. */
export class ApiError extends Error {
  constructor(
    message: string,
    readonly reason: Problem['reason'],
  ) {
    super(message);
  }
}

@Injectable({ providedIn: 'root' })
export class Api {
  getStatus = () => this.send<Status>('/status');
  startRun = (signal: AbortSignal) => this.send<NewRun>('/runs', {}, signal);
  decide = (request: StepRequest, signal: AbortSignal) =>
    this.send<Decided>('/steps', request, signal);
  /** Counts for everybody. Nobody waits for it. */
  count = (outcome: Outcome) => void this.send('/outcomes', outcome).catch(() => undefined);

  private async send<T>(path: string, body?: object, signal?: AbortSignal): Promise<T> {
    const response = await fetch(`/api${path}`, {
      method: body ? 'POST' : 'GET',
      headers: body ? { 'Content-Type': 'application/json' } : undefined,
      body: body && JSON.stringify(body),
      signal: AbortSignal.any([AbortSignal.timeout(PATIENCE), ...(signal ? [signal] : [])]),
    }).catch(() => {
      signal?.throwIfAborted();
      throw new ApiError(NO_ANSWER, 'failed');
    });
    const answer = await response.json().catch(() => undefined);
    if (response.ok && answer) return answer;
    throw new ApiError(answer?.text ?? NO_ANSWER, answer?.reason ?? 'failed');
  }
}
