/** It decides after so many pictures, about once a second. */
const PICTURES = 50;
/** In seconds. If more than half of the pictures take longer, it is too slow. */
const TOO_SLOW = 1 / 48;
const STEP = 0.8;
const LEAST = 0.5;
/** After so many quick rounds it tries again with more pixels, but not again and again */
const PATIENCE = 6;

/** Draws fewer pixels when the pictures come too slowly. */
export class Pace {
  /** Share of the full sharpness, 0.5 to 1 */
  sharpness = 1;
  private times: number[] = [];
  private slowest = Infinity;
  private quickRounds = 0;
  private triesLeft = 2;
  private isHopeless = false;

  /** Takes the seconds since the last picture. True when the sharpness has changed. */
  add(seconds: number): boolean {
    this.times.push(seconds);
    if (this.times.length < PICTURES) return false;
    const usual = this.times.sort((a, b) => a - b)[PICTURES / 2];
    this.times = [];
    const before = this.sharpness;
    if (usual > TOO_SLOW) this.slowDown(usual);
    else this.speedUp();
    return this.sharpness !== before;
  }

  private slowDown(usual: number): void {
    this.quickRounds = 0;
    if (this.isHopeless) return;
    // Fewer pixels did not help, so something else is slow, for example a screen that saves energy
    this.isHopeless = usual > this.slowest * 0.93;
    this.slowest = usual;
    this.sharpness = this.isHopeless
      ? Math.min(1, this.sharpness / STEP)
      : Math.max(LEAST, this.sharpness * STEP);
  }

  private speedUp(): void {
    this.slowest = Infinity;
    if (this.sharpness === 1 || !this.triesLeft || ++this.quickRounds < PATIENCE) return;
    [this.sharpness, this.quickRounds] = [Math.min(1, this.sharpness / STEP), 0];
    this.triesLeft--;
  }
}
