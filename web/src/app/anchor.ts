import { afterNextRender, Directive, ElementRef, inject } from '@angular/core';

/** A part of the page that comes a moment later than the rest. Whoever follows a link to it still gets there. */
@Directive({ selector: '[appAnchor]' })
export class Anchor {
  constructor() {
    const element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    afterNextRender(() => {
      if (location.hash === `#${element.id}`) element.scrollIntoView();
    });
  }
}
