import type { Place, Snapshot } from '../../../../api/src/contract';
import { Atmosphere, type Mood } from './atmosphere';
import { Crowd, makeRoom } from './crowd';
import { Engineer } from './engineer';
import { Pace } from './pace';
import { Pointer } from './pointer';
import { Staff } from './staff';
import { Stage } from './stage';
import { View } from './view';

export type { Mood };

/** Milliseconds. When nobody has watched for so long, people are at their new places already and do not walk there. */
const UNSEEN = 1500;
const LONGEST_STEP = 0.05;
const AWE = 1.15;

/** A small living hospital: wooden people walk through a white model and do what the snapshots say. */
export class Miniature {
  /** Done as soon as the first picture is drawn. Before that the canvas is empty. */
  readonly ready: Promise<void>;
  private readonly isStill: boolean;
  private readonly view = new View();
  private readonly pointer: Pointer;
  private readonly stage: Stage;
  private readonly atmosphere: Atmosphere;
  private readonly crowd: Crowd;
  private readonly staff: Staff;
  private readonly engineer: Engineer;
  private readonly pace = new Pace();
  private readonly sizes = new ResizeObserver(() => this.fit());
  private readonly lean = { x: 0, y: 0 };
  /** The size and sharpness that everything is made for right now */
  private shape = '';
  private beReady!: () => void;
  private next = 0;
  /** When the last picture was drawn */
  private last = -Infinity;
  private time = 0;
  private isPaused = false;

  /** still: for people who want less motion. Everybody stands at the right place, nothing walks. Throws if there is no WebGL. */
  constructor(
    private readonly canvas: HTMLCanvasElement,
    { still = false }: { still?: boolean } = {},
  ) {
    this.isStill = still;
    this.atmosphere = new Atmosphere(still);
    this.crowd = new Crowd(still);
    this.staff = new Staff(still);
    this.engineer = new Engineer(still);
    this.stage = new Stage(canvas, this.atmosphere.uniforms, this.engineer.uniforms);
    this.pointer = new Pointer(canvas, this.view);
    this.ready = new Promise((resolve) => (this.beReady = resolve));
    this.sizes.observe(canvas);
    this.fit();
    this.resume();
  }

  set onPlace(tell: ((place: Place, kind: 'point' | 'leave' | 'choose') => void) | undefined) {
    this.pointer.onPlace = tell;
  }

  /** The places that somebody can choose right now. The pointer becomes a hand there. */
  offer(places: ReadonlySet<Place>): void {
    this.pointer.offer(places);
  }

  /** The state of the hospital, about four times a second. In between everything moves smoothly. */
  show({ people, places, services }: Snapshot): void {
    const isUnseen = performance.now() - this.last > UNSEEN;
    this.crowd.show(people, isUnseen);
    this.staff.show(this.crowd.places, isUnseen);
    this.atmosphere.show(places, services);
    this.redraw();
  }

  setMood(mood: Mood): void {
    this.atmosphere.setMood(mood);
    if (mood === 'repaired' && !this.isStill) this.lookUp();
    this.redraw();
  }

  /** The engineer runs to this place and works there. null: goes away, the hospital is fine without. */
  send(place: Place | null): void {
    this.engineer.send(place);
    this.redraw();
  }

  /** The engineer raises the lantern as long as the visitor has to decide something. */
  ask(isOpen: boolean): void {
    this.engineer.ask(isOpen);
    this.redraw();
  }

  /** A place that somebody points at or is about to break, null for none */
  highlight(place: Place | null): void {
    this.atmosphere.highlight(place);
    this.redraw();
  }

  /** Where the middle of the label of a place belongs, in CSS pixels of the canvas */
  locate(place: Place): { x: number; y: number } {
    this.fit();
    return this.view.labelOf(place);
  }

  /** Nothing is drawn while nobody can see it. */
  pause(): void {
    cancelAnimationFrame(this.next);
    [this.next, this.isPaused] = [0, true];
  }

  resume(): void {
    this.isPaused = false;
    this.next ||= requestAnimationFrame(this.frame);
  }

  dispose(): void {
    this.pause();
    this.sizes.disconnect();
    this.pointer.dispose();
    this.atmosphere.dispose();
    this.stage.dispose();
  }

  private readonly frame = (now: number) => {
    this.next = 0;
    if (!this.stage.prepare()) {
      this.next = requestAnimationFrame(this.frame);
      return;
    }
    const passed = Math.min(LONGEST_STEP, (now - this.last) / 1000);
    this.last = now;
    if (this.pace.add(passed)) this.fit();
    this.live(passed);
    this.draw();
    this.beReady();
    if (!this.isStill) this.next = requestAnimationFrame(this.frame);
  };

  /** A still model is drawn again only when something has changed. */
  private redraw(): void {
    if (this.isStill && !this.isPaused) this.next ||= requestAnimationFrame(this.frame);
  }

  private live(seconds: number): void {
    this.time += seconds;
    const { time, atmosphere, crowd, staff, engineer } = this;
    const { viewer } = this.view;
    atmosphere.step(seconds, time);
    crowd.step(seconds, time, viewer);
    staff.step(seconds, time, viewer);
    engineer.step(seconds, time, viewer, atmosphere.darkness);
    const { figures } = this;
    makeRoom(figures, seconds);
    this.stage.figures.update(figures);
    this.stage.machine.step(this.isStill ? 0 : seconds * atmosphere.levelOf('lab'));
    if (!this.isStill) this.follow(seconds);
  }

  private draw(): void {
    const { atmosphere } = this;
    this.stage.draw(
      this.view.camera,
      atmosphere.isNight ? atmosphere.uniforms.toBeacon.value : undefined,
    );
  }

  private get figures() {
    return [this.engineer, ...this.staff.figures, ...this.crowd.figures];
  }

  /** The warm light comes back, and everybody stops for a second when it reaches them. */
  private lookUp(): void {
    for (const { walker } of this.figures) {
      walker.lookUp(this.atmosphere.arrivalAt(walker) + (walker.seed % 7) * 0.03, AWE);
    }
  }

  private follow(seconds: number): void {
    const share = 1 - Math.exp(-5 * seconds);
    this.lean.x += (this.pointer.lean.x - this.lean.x) * share;
    this.lean.y += (this.pointer.lean.y - this.lean.y) * share;
    this.view.lean(this.lean.x, this.lean.y);
  }

  private fit(): void {
    const { clientWidth: width, clientHeight: height } = this.canvas;
    const { sharpness } = this.pace;
    const shape = [width, height, sharpness].join();
    if (!width || !height || shape === this.shape) return;
    this.shape = shape;
    this.view.resize(width, height);
    this.stage.resize(width, height, sharpness);
    // Resizing empties the canvas, and nobody should see that
    if (this.last > 0) this.draw();
  }
}
