import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import type { Place } from '../../../../api/src/contract';
import { HospitalLink } from '../hospital/hospital-link';
import { LINE_COLORS } from '../scene/colors';
import type { Miniature, Mood } from '../scene/miniature';
import { Visit } from '../visit/visit';
import { PLACE_NAMES, PLACES } from '../words';
import { placeOf } from './whereabouts';

interface Sign {
  place: Place;
  name: string;
  color: string;
  x: number;
  y: number;
}

/** The hospital as a white model on the paper. A picture stands there until the living one has been loaded. */
@Component({
  selector: 'app-model',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './model.html',
  styleUrl: './model.css',
  host: { '[class.night]': '!visit.isFine()' },
})
export class Model {
  /** The place that the visitor points at in the list of breaks */
  readonly pointed = input<Place>();
  readonly placeChosen = output<Place>();
  /** The first picture is there, and everything heavy may begin. */
  readonly pictured = output<void>();

  protected readonly visit = inject(Visit);
  private readonly hospital = inject(HospitalLink);
  private readonly destroyRef = inject(DestroyRef);

  /** The places where a tap opens the list. In the waiting room there is nothing to break. */
  protected readonly breakable = computed<ReadonlySet<Place>>(
    () => new Set(this.visit.canBreak() ? this.hospital.faults().map(({ place }) => place) : []),
  );
  protected readonly isAlive = signal(false);
  protected readonly signs = signal<Sign[]>([]);
  /** The place under the pointer */
  protected readonly touched = signal<Place | undefined>(undefined);
  /** The places in trouble, and how many people wait there. Outside of an emergency nobody makes a fuss about a queue. */
  protected readonly troubles = computed(() => {
    const views = this.visit.isFine() ? [] : (this.hospital.snapshot()?.places ?? []);
    return new Map(
      views.filter(({ state }) => state !== 'fine').map(({ place, waiting }) => [place, waiting]),
    );
  });

  private readonly canvas = viewChild.required<ElementRef<HTMLCanvasElement>>('canvas');
  private readonly miniature = signal<Miniature | undefined>(undefined);
  private readonly mood = computed<Mood>(() => {
    if (!this.visit.isFine()) return 'alarm';
    return this.visit.phase() === 'ended' ? 'repaired' : 'calm';
  });
  /** Where the engineer works. While it thinks, it stays where it was. */
  private readonly engineerAt = computed(() => {
    if (!this.visit.isEmergency()) return undefined;
    const programs = this.hospital.programs();
    const places = this.visit
      .caseFile()
      .entries.map(({ decision }) => placeOf(decision.call, programs));
    return places.findLast(Boolean) ?? this.hospital.snapshot()?.alarms[0]?.place ?? 'waiting-room';
  });
  /** What the visitor has just broken, until everybody can see it */
  private readonly broken = computed(() => {
    if (this.visit.phase() !== 'broken') return undefined;
    const [first] = this.visit.breaks();
    return this.hospital.faults().find(({ id }) => id === first.fault)?.place;
  });

  constructor() {
    effect(() => {
      const [miniature, snapshot] = [this.miniature(), this.hospital.snapshot()];
      if (snapshot) miniature?.show(snapshot);
    });
    effect(() => this.miniature()?.setMood(this.mood()));
    effect(() => this.miniature()?.offer(this.breakable()));
    effect(() => this.miniature()?.send(this.engineerAt() ?? null));
    effect(() => this.miniature()?.ask(this.visit.phase() === 'asking'));
    effect(() =>
      this.miniature()?.highlight(this.pointed() ?? this.broken() ?? this.touched() ?? null),
    );
  }

  /** Without WebGL or without a connection the picture stays, and everything else works as well. */
  protected async bringToLife(): Promise<void> {
    await painted();
    this.pictured.emit();
    const canvas = this.canvas().nativeElement;
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    let miniature: Miniature;
    try {
      const { Miniature } = await import('../scene/miniature');
      miniature = new Miniature(canvas, { still });
    } catch {
      return;
    }
    miniature.onPlace = (place, kind) => {
      if (kind === 'choose') this.placeChosen.emit(place);
      else this.touched.set(kind === 'point' ? place : undefined);
    };
    const watching = this.watch(miniature, canvas);
    this.destroyRef.onDestroy(() => {
      watching.forEach((observer) => observer.disconnect());
      miniature.dispose();
    });
    this.miniature.set(miniature);
    await miniature.ready;
    this.isAlive.set(true);
  }

  private watch(miniature: Miniature, canvas: HTMLCanvasElement) {
    const resizing = new ResizeObserver(() => this.signs.set(placeSigns(miniature)));
    const seeing = new IntersectionObserver(([{ isIntersecting }]) =>
      isIntersecting ? miniature.resume() : miniature.pause(),
    );
    resizing.observe(canvas);
    seeing.observe(canvas);
    return [resizing, seeing];
  }
}

/** The page can be seen. Without this a slow phone would build the model first and show the words after that. */
const painted = () => new Promise((resolve) => requestAnimationFrame(() => setTimeout(resolve)));

const placeSigns = (miniature: Miniature): Sign[] =>
  PLACES.map((place) => ({
    place,
    name: PLACE_NAMES[place],
    color: LINE_COLORS[place],
    ...miniature.locate(place),
  }));
