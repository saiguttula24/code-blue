import { Injectable, signal } from '@angular/core';

/** Milliseconds. A phone comes out of the tunnel after some seconds. Whoever is offline for longer has other worries. */
const PATIENCE = 60_000;

/** The way from this browser to the server */
@Injectable({ providedIn: 'root' })
export class Connection {
  /** The engineer cannot go on because the browser is offline. */
  readonly isLost = signal(false);

  /** Done at once if the browser is online, else as soon as it is, or when it takes too long. */
  async wait(leaving: AbortSignal): Promise<void> {
    if (navigator.onLine) return;
    this.isLost.set(true);
    const isEnough = AbortSignal.any([leaving, AbortSignal.timeout(PATIENCE)]);
    await new Promise<void>((resolve) => {
      window.addEventListener('online', () => resolve(), { once: true, signal: isEnough });
      isEnough.addEventListener('abort', () => resolve(), { once: true });
    });
    this.isLost.set(false);
    leaving.throwIfAborted();
  }
}
