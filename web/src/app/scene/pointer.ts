import type { Place } from '../../../../api/src/contract';
import { ROOMS, roomOf } from './floor-plan';
import type { View } from './view';

const clamp = (value: number) => Math.min(1, Math.max(-1, value));
/** People point at the middle of a wall or a figure rather than at the floor */
const HEIGHT = 0.3;

/** Which place somebody points at, and from where they look */
export class Pointer {
  /** From -1 to 1, right and down */
  readonly lean = { x: 0, y: 0 };
  onPlace?: (place: Place, kind: 'point' | 'leave' | 'choose') => void;
  private choices: ReadonlySet<Place> = new Set();
  private place: Place | null = null;
  private level?: { x: number; y: number };
  private readonly quit = new AbortController();

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly view: View,
  ) {
    // On a phone people scroll past the model or zoom into it, and a tap chooses a place at once
    canvas.style.touchAction = 'manipulation';
    const { signal } = this.quit;
    canvas.addEventListener(
      'pointermove',
      (event) => event.pointerType === 'mouse' && this.point(this.under(event)),
      { signal },
    );
    canvas.addEventListener('pointerleave', () => this.point(null), { signal });
    canvas.addEventListener('click', (event) => this.tell(this.under(event), 'choose'), { signal });
    window.addEventListener('pointermove', (event) => this.follow(event), {
      signal,
      passive: true,
    });
    window.addEventListener('deviceorientation', (event) => this.tilt(event), { signal });
  }

  dispose(): void {
    this.quit.abort();
    this.canvas.style.cursor = '';
  }

  /** Only these places can be chosen from now on. */
  offer(choices: ReadonlySet<Place>): void {
    this.choices = choices;
    if (this.place && !choices.has(this.place)) this.point(null);
  }

  private under({ clientX, clientY }: MouseEvent): Place | null {
    const { left, top } = this.canvas.getBoundingClientRect();
    const room = roomOf(this.view.spotAt(clientX - left, clientY - top, HEIGHT));
    const place = ROOMS[room]?.place;
    return place && this.choices.has(place) ? place : null;
  }

  private point(place: Place | null): void {
    if (place === this.place) return;
    this.tell(this.place, 'leave');
    this.place = place;
    this.canvas.style.cursor = place ? 'pointer' : '';
    this.tell(place, 'point');
  }

  private tell(place: Place | null, kind: 'point' | 'leave' | 'choose'): void {
    if (place) this.onPlace?.(place, kind);
  }

  private follow({ pointerType, clientX, clientY }: PointerEvent): void {
    if (pointerType !== 'mouse') return;
    [this.lean.x, this.lean.y] = [(clientX / innerWidth) * 2 - 1, (clientY / innerHeight) * 2 - 1];
  }

  /** However somebody holds the phone is level, and the model follows small movements. */
  private tilt({ gamma, beta }: DeviceOrientationEvent): void {
    if (gamma === null || beta === null) return;
    this.level ??= { x: gamma, y: beta };
    this.level.x += (gamma - this.level.x) * 0.01;
    this.level.y += (beta - this.level.y) * 0.01;
    [this.lean.x, this.lean.y] = [
      clamp((gamma - this.level.x) / 18),
      clamp((beta - this.level.y) / 18),
    ];
  }
}
