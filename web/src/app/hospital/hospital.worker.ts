import initSqlJs from 'sql.js';
import type { Hospital, ServiceName, Snapshot } from '../../../../api/src/contract';
import { explainBreak, FAULTS, openHospital, SERVICES } from '../../../../api/src/hospital';
import { Heart } from '../pulse/heart';
import type { Beat } from '../pulse/heartbeat';
import type { News, Order } from './messages';

/** Milliseconds. The hospital moves on in steps, and the page gets a view of it after every second step. */
const STEP = 50;
const STEPS_FOR_A_VIEW = 2;
/** What a slow device or a hidden tab has missed beyond this is not made up for. */
const LONGEST_GAP = 250;
/** The doors open, and after this time the house is full of people. The page sees it from then on. */
const MORNING = 20_000;

const sqlite = initSqlJs({ locateFile: () => '/sql-wasm-browser.wasm' });
let hospital: Hospital | undefined;
let heart = new Heart();
let last: Snapshot;
let beats: Beat[] = [];
let service: ServiceName | undefined;
let isPaused = false;

const programs = Object.entries(SERVICES).map(([name, words]) => ({
  name: name as ServiceName,
  ...words,
}));

const tell = (news: News) => postMessage(news);

addEventListener('message', ({ data }: MessageEvent<Order>) => {
  carryOut(data).catch((error) => tell({ type: 'broken-down', reason: String(error) }));
});

async function carryOut(order: Order): Promise<void> {
  if (order.type === 'open') return open(order.seed);
  if (order.type === 'pause') {
    isPaused = order.isPaused;
    return;
  }
  if (!hospital) return;
  switch (order.type) {
    case 'break':
      hospital.break(...order.breaks);
      return tell({ type: 'broken', truths: order.breaks.map(explainBreak) });
    case 'use':
      return hospital.use(order.call, (value) => tell({ type: 'answer', id: order.id, value }));
    case 'check':
      return tell({ type: 'answer', id: order.id, value: hospital.check() });
    case 'look':
      service = order.service;
      return;
    case 'leave-message':
      return hospital.leaveMessage(order.text);
  }
}

/** The first one takes a while, because all patients are entered into the database. A second one opens at once. */
async function open(seed: number): Promise<void> {
  const isFirst = !hospital;
  const next = openHospital({ seed, sqlite: await sqlite });
  [hospital, heart, beats] = [next, new Heart(), []];
  for (let time = 0; time < MORNING; time += STEP) move(next);
  tell({ type: 'directory', faults: FAULTS, programs });
  show(next);
  if (isFirst) live();
}

/** One second of the hospital is one second for the visitor. */
function live(): void {
  let before = performance.now();
  let missed = 0;
  let steps = 0;
  setInterval(() => {
    const now = performance.now();
    missed = isPaused ? 0 : Math.min(missed + now - before, LONGEST_GAP);
    before = now;
    for (; hospital && missed >= STEP; missed -= STEP) {
      move(hospital);
      if (++steps % STEPS_FOR_A_VIEW === 0) show(hospital);
    }
  }, STEP / 2);
}

function move(hospital: Hospital): void {
  hospital.run(STEP);
  last = hospital.snapshot();
  const beat = heart.listen(last);
  if (beat) beats.push(beat);
}

function show(hospital: Hospital): void {
  tell({ type: 'view', snapshot: last, beats, details: service && hospital.look(service) });
  beats = [];
}
