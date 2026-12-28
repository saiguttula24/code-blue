import { type Beat, lineAt, REACH } from './heartbeat';

/** Millimeters in a second, the speed of the paper in hospitals all over the world */
const SPEED = 25;
/** Millimeters of empty paper in front of the pen */
const GAP = 7;
/** Millimeters. Here the line bends into the thread of the case file, and after the bend it needs some room to rise. */
const BEND = 3;
const RISING = 5;
/** Shares of the height: where the line rests, and how far a healthy beat rises above it */
const REST = 0.7;
const RISE = 0.62;
/** Where on the paper the pen starts, as a share of the width. What is before it has been drawn already. */
const START = 0.6;
/** Milliseconds. After a longer pause the pen goes on where it stands. It does not catch up. */
const PAUSE = 1000;
/** Pixels between two points of the line */
const FINE = 0.5;

export interface Look {
  beats: Beat[];
  /** Milliseconds, the clock of the hospital */
  now: number;
}

/** The name of a color of the page, and since when the pen writes with it */
interface Ink {
  color: '--ink' | '--blue';
  since: number;
}

/** Draws the pulse line on a canvas from left to right, and then again from the left. The paper does not move. */
export class Pen {
  /** Milliseconds between two strokes. Whoever wants less motion gets one stroke in a second. */
  pace = 0;
  private readonly context: CanvasRenderingContext2D;
  private inks: Ink[] = [{ color: '--ink', since: 0 }];
  private isTied = false;
  private width = 0;
  private height = 0;
  /** Pixels for a millimeter */
  private unit = 5;
  /** The left edge of the line */
  private left = 0;
  private x = 0;
  private time = 0;

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly tip: HTMLElement,
    private readonly look: () => Look,
  ) {
    this.context = canvas.getContext('2d')!;
  }

  /** Draws as long as somebody can see it. */
  run(signal: AbortSignal): void {
    let isVisible = false;
    const resizing = new ResizeObserver(() => this.takeNewPaper());
    const watching = new IntersectionObserver(([entry]) => {
      isVisible = entry.isIntersecting;
      if (isVisible && this.width) this.takeNewPaper();
    });
    resizing.observe(this.canvas);
    watching.observe(this.canvas);
    signal.addEventListener('abort', () => {
      resizing.disconnect();
      watching.disconnect();
    });
    const move = () => {
      if (signal.aborted) return;
      if (isVisible) this.move();
      requestAnimationFrame(move);
    };
    requestAnimationFrame(move);
  }

  /** The line shows for a while when the color has changed. */
  write(color: Ink['color']): void {
    if (color !== this.inks.at(-1)?.color) this.inks.push({ color, since: this.look().now });
  }

  /** Ties the line to the thread of the case file, or lets it run over the whole page again. */
  tie(isTied: boolean): void {
    if (isTied === this.isTied) return;
    this.isTied = isTied;
    if (this.width) this.takeNewPaper();
  }

  /** New paper, and the line of the last seconds is on it already. */
  private takeNewPaper(): void {
    const { canvas, context } = this;
    const ratio = Math.min(devicePixelRatio, 2);
    [this.width, this.height] = [canvas.clientWidth, canvas.clientHeight];
    [canvas.width, canvas.height] = [this.width * ratio, this.height * ratio];
    context.scale(ratio, ratio);
    context.lineJoin = context.lineCap = 'round';
    context.lineWidth = parseFloat(this.read('--stroke'));
    this.unit = parseFloat(this.read('--mm'));
    this.left = this.isTied ? parseFloat(this.read('--edge')) + BEND * this.unit : 0;
    this.time = this.look().now;
    this.x = Math.max(this.left, Math.min(this.x || this.width * START, this.width));
    if (this.isTied) this.drawBend();
    this.draw(this.left, this.x);
    this.draw(this.x + GAP * this.unit, this.width, this.width - this.left);
  }

  private move(): void {
    const { now } = this.look();
    const passed = now - this.time;
    if (!this.width || (passed >= 0 && passed < this.pace)) return;
    this.time = now;
    // A new hospital has opened, and its clock starts again.
    if (passed < 0) this.inks = [{ color: this.inks.at(-1)!.color, since: 0 }];
    if (passed < 0 || passed > PAUSE + this.pace) return;
    const from = this.x;
    this.x = Math.min(from + passed * this.speed, this.width);
    this.context.clearRect(from + 1, 0, this.x - from + GAP * this.unit, this.height);
    this.draw(from, this.x);
    this.tip.hidden = false;
    this.tip.style.translate = `${this.x}px ${this.heightAt(this.x, now)}px`;
    if (this.x >= this.width) this.x = this.left;
  }

  /** Pixels in a millisecond */
  private get speed(): number {
    return (SPEED * this.unit) / 1000;
  }

  /** The line between two places on the paper. The pen was there some pixels before it came to where it is now. */
  private draw(from: number, to: number, earlier = 0): void {
    const start = this.time - (this.x - from + earlier) / this.speed;
    const end = start + (to - from) / this.speed;
    this.inks.forEach(({ color, since }, index) => {
      const [first, last] = [
        Math.max(start, since),
        Math.min(end, this.inks[index + 1]?.since ?? end),
      ];
      if (first >= last) return;
      this.context.strokeStyle = this.read(color);
      this.stroke(from + (first - start) * this.speed, first, last);
    });
  }

  private stroke(from: number, first: number, last: number): void {
    const beats = this.beatsBetween(first, last);
    this.context.beginPath();
    const lineTo = (at: number) => {
      const x = from + (at - first) * this.speed;
      this.context.lineTo(x, this.heightAt(x, at, beats));
    };
    for (let at = first; at < last; at += FINE / this.speed) lineTo(at);
    lineTo(last);
    this.context.stroke();
  }

  private heightAt(x: number, at: number, beats = this.beatsBetween(at, at)): number {
    const room = this.isTied ? Math.min(1, (x - this.left) / (RISING * this.unit)) : 1;
    return this.height * (REST - RISE * room * lineAt(beats, at));
  }

  private beatsBetween(from: number, to: number): Beat[] {
    const reach = REACH * 1000;
    return this.look().beats.filter(({ at }) => at > from - reach && at < to + reach);
  }

  private drawBend(): void {
    const { context, left, height, unit } = this;
    const [rest, start] = [height * REST, left - BEND * unit];
    // The case file stands above the line on a wide screen, and below it on a phone.
    const isAbove = this.read('--thread-goes') === 'up';
    const [end, bend] = isAbove ? [0, rest - BEND * unit] : [height, rest + BEND * unit];
    context.strokeStyle = this.read('--blue');
    context.beginPath();
    context.moveTo(start, end);
    context.lineTo(start, bend);
    context.quadraticCurveTo(start, rest, left, rest);
    context.stroke();
  }

  private read(name: string): string {
    return getComputedStyle(this.canvas).getPropertyValue(name).trim();
  }
}
