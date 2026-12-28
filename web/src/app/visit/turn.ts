import { ApplicationRef, effect, inject, linkedSignal, type Signal, signal } from '@angular/core';

/**
 * Follows a scene, but changes the page in one piece: the browser moves the hospital from its old place
 * to the new one and lets the words around it change. Browsers that cannot do this change at once.
 */
export function turnWith<T>(scene: Signal<T>): Signal<T> {
  const app = inject(ApplicationRef);
  const shown = signal(scene());
  const isStill = matchMedia('(prefers-reduced-motion: reduce)').matches;
  effect(() => {
    const next = scene();
    if (next === shown()) return;
    if (isStill || !document.startViewTransition || document.hidden) return shown.set(next);
    const turn = document.startViewTransition(() => {
      shown.set(scene());
      app.tick();
    });
    // When the next scene comes too early, the browser skips the movement. The page has changed anyway.
    turn.ready.catch(() => undefined);
  });
  return shown.asReadonly();
}

/** Something that belongs to a scene. It is there from the turn to this scene to the turn away from it, and not a moment less. */
export function holdWhile<T>(
  isShown: () => boolean,
  what: () => T | undefined,
): Signal<T | undefined> {
  return linkedSignal<{ isShown: boolean; now?: T }, T | undefined>({
    source: () => ({ isShown: isShown(), now: what() }),
    computation: ({ isShown, now }, before) => (isShown ? (now ?? before?.value) : undefined),
  }).asReadonly();
}
