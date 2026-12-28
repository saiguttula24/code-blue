import { computed, Injectable, signal } from '@angular/core';
import type {
  Break,
  Check,
  Fault,
  ServiceDetails,
  ServiceName,
  Snapshot,
  ToolCall,
  ToolResult,
} from '../../../../api/src/contract';
import type { Beat } from '../pulse/heartbeat';
import { countWaiting } from '../words';
import type { News, Order, Program, Truth } from './messages';

/** Milliseconds. Between two views the clock runs on, but never further than this ahead of the hospital. */
const AHEAD = 200;

type Listener = (snapshot: Snapshot) => void;

interface Question {
  resolve: (value: never) => void;
  reject: (reason: Error) => void;
}

/** The hospital lives in a worker, so that a slow search in its database never stops the page. */
@Injectable({ providedIn: 'root' })
export class HospitalLink {
  readonly snapshot = signal<Snapshot | undefined>(undefined);
  readonly waiting = computed(() => {
    const snapshot = this.snapshot();
    return snapshot ? countWaiting(snapshot) : 0;
  });
  /** What can be broken, and what runs in there */
  readonly faults = signal<Fault[]>([]);
  readonly programs = signal<Program[]>([]);
  /** What the visitor has really done. The engineer never hears it. */
  readonly truths = signal<Truth[]>([]);
  /** The program that the visitor looks into */
  readonly details = signal<ServiceDetails | undefined>(undefined);
  /** The program of the hospital has crashed, or this browser cannot run it. */
  readonly hasBrokenDown = signal(false);
  /** All beats since the hospital has opened. The pulse lines read them while they draw. */
  beats: Beat[] = [];

  private worker?: Worker;
  /** Views of the hospital before are still on their way when a new one opens. */
  private isOpening = false;
  private heardAt = 0;
  private latest = 0;
  private lastId = 0;
  private readonly questions = new Map<number, Question>();
  private readonly listeners = new Set<Listener>();

  constructor() {
    document.addEventListener('visibilitychange', () => this.pause(document.hidden));
  }

  /** A new and healthy hospital. The one before it closes. */
  async open(seed: number): Promise<void> {
    this.worker ??= this.startWorker();
    this.isOpening = true;
    this.questions.forEach(({ reject }) => reject(new Error('This hospital has closed')));
    this.questions.clear();
    this.beats = [];
    this.tell({ type: 'open', seed });
    await this.until(() => true);
  }

  break = (...breaks: Break[]) => this.tell({ type: 'break', breaks });
  leaveMessage = (text: string) => this.tell({ type: 'leave-message', text });
  look(service?: ServiceName): void {
    this.details.set(undefined);
    this.tell({ type: 'look', service });
  }

  use = (call: ToolCall) => this.ask<ToolResult>((id) => ({ type: 'use', id, call }));
  check = () => this.ask<Check>((id) => ({ type: 'check', id }));

  /** The clock of the hospital, in milliseconds. When a view comes late it stands still for a moment, but it never goes back. */
  now = (): number => {
    const ahead = Math.min(performance.now() - this.heardAt, AHEAD);
    this.latest = Math.max(this.latest, (this.snapshot()?.now ?? 0) + ahead);
    return this.latest;
  };

  /** Waits for a view of the hospital that has what is wanted. */
  until(isIt: (snapshot: Snapshot) => boolean, signal?: AbortSignal): Promise<Snapshot> {
    return new Promise((resolve, reject) => {
      signal?.throwIfAborted();
      const listener: Listener = (snapshot) => {
        if (!isIt(snapshot)) return;
        this.listeners.delete(listener);
        resolve(snapshot);
      };
      this.listeners.add(listener);
      signal?.addEventListener('abort', () => {
        this.listeners.delete(listener);
        reject(signal.reason);
      });
    });
  }

  private startWorker(): Worker {
    const worker = new Worker(new URL('./hospital.worker', import.meta.url), { type: 'module' });
    worker.onmessage = ({ data }: MessageEvent<News>) => this.hear(data);
    worker.onerror = () => this.hasBrokenDown.set(true);
    return worker;
  }

  private pause = (isPaused: boolean) => this.tell({ type: 'pause', isPaused });
  private tell = (order: Order) => this.worker?.postMessage(order);

  private ask<T>(order: (id: number) => Order): Promise<T> {
    const id = ++this.lastId;
    return new Promise((resolve, reject) => {
      this.questions.set(id, { resolve, reject });
      this.tell(order(id));
    });
  }

  private hear(news: News): void {
    if (news.type === 'broken-down') return this.hasBrokenDown.set(true);
    if (news.type === 'broken') return this.truths.set(news.truths);
    if (news.type === 'directory') {
      this.isOpening = false;
      this.faults.set(news.faults);
      this.programs.set(news.programs);
      return;
    }
    if (news.type === 'answer') {
      this.questions.get(news.id)?.resolve(news.value as never);
      this.questions.delete(news.id);
      return;
    }
    if (this.isOpening) return;
    const isNew = news.snapshot.now < (this.snapshot()?.now ?? 0);
    if (isNew) this.latest = 0;
    this.heardAt = performance.now();
    this.beats.push(...news.beats);
    this.snapshot.set(news.snapshot);
    this.details.set(news.details);
    this.listeners.forEach((listener) => listener(news.snapshot));
  }
}
