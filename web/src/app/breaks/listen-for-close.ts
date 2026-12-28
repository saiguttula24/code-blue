import type { DestroyRef } from '@angular/core';

/** The types of TypeScript do not know it yet, and neither do all browsers. */
declare const CloseWatcher: (new () => EventTarget & { destroy(): void }) | undefined;

/**
 * Calls `close` when somebody presses Escape. Where the browser allows it, the back button of a phone does the same.
 * Otherwise it would leave the page.
 */
export function listenForClose(close: () => void, destroyRef: DestroyRef): void {
  if (typeof CloseWatcher === 'function') {
    const watcher = new CloseWatcher();
    watcher.addEventListener('close', close);
    destroyRef.onDestroy(() => watcher.destroy());
    return;
  }
  const leaving = new AbortController();
  const { signal } = leaving;
  document.addEventListener('keydown', ({ key }) => key === 'Escape' && close(), { signal });
  destroyRef.onDestroy(() => leaving.abort());
}
