import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

interface Piece {
  text: string;
  isHidden: boolean;
}

/** '[name 1] is late' has two pieces: the hidden name and the rest. */
export const cutAtNames = (text: string): Piece[] =>
  text
    .split(/(\[[a-z ]+ \d+\])/)
    .filter(Boolean)
    .map((piece) => {
      const isHidden = /^\[[a-z ]+ \d+\]$/.test(piece);
      return { text: isHidden ? piece.slice(1, -1) : piece, isHidden };
    });

/** A line that a program of the hospital has written. Names of patients are black bars. */
@Component({
  selector: 'app-printed',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @for (piece of pieces(); track $index) {
      <span [class.hidden]="piece.isHidden">{{ piece.text }}</span>
    }
  `,
  styleUrl: './printed.css',
})
export class Printed {
  readonly line = input.required<string>();
  protected readonly pieces = computed(() => cutAtNames(this.line()));
}
