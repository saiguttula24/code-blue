import { DestroyRef, Directive, ElementRef, inject, signal } from '@angular/core';

/** Pixels. So close to the end counts as the end. */
const NEAR = 48;

export interface Scrolled {
  /** How far it is scrolled, and how far it can be, both in pixels */
  top: number;
  end: number;
}

/** Whoever scrolls back wants to read, and is left alone until the end is in view again. */
export function isFollowing(was: boolean, before: Scrolled, now: Scrolled): boolean {
  if (now.end - now.top < NEAR) return true;
  // A new step has come, or a phone was turned. Then the browser has scrolled, and not a person.
  if (now.end !== before.end) return was;
  return now.top < before.top ? false : was;
}

/** Keeps the end of a text that grows in view, on an element that scrolls. */
@Directive({
  selector: '[appFollow]',
  exportAs: 'follow',
  host: { '(scroll)': 'look()', '(click)': 'stay($event)' },
})
export class Follow {
  readonly isFollowing = signal(true);
  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private before: Scrolled = { top: 0, end: 0 };

  constructor() {
    const watching = new ResizeObserver(() => this.isFollowing() && this.goToEnd());
    watching.observe(this.element);
    const growing = new MutationObserver(() => this.isFollowing() && this.goToEnd());
    growing.observe(this.element, { childList: true, subtree: true });
    inject(DestroyRef).onDestroy(() => {
      watching.disconnect();
      growing.disconnect();
    });
  }

  goToEnd(): void {
    const isStill = matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.element.scrollTo({
      top: this.element.scrollHeight,
      behavior: isStill ? 'instant' : 'smooth',
    });
    this.isFollowing.set(true);
  }

  /** Whoever opens something wants to read it and not to be carried away. */
  protected stay({ target }: Event): void {
    if ((target as Element).closest('[aria-expanded]')) this.isFollowing.set(false);
  }

  protected look(): void {
    const { scrollTop: top, scrollHeight, clientHeight } = this.element;
    const now = { top, end: scrollHeight - clientHeight };
    this.isFollowing.set(isFollowing(this.isFollowing(), this.before, now));
    this.before = now;
  }
}
