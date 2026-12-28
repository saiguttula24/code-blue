import type { Snapshot } from '../../../../api/src/contract';
import { Heart } from './heart';
import { lineAt } from './heartbeat';

const BEAT = 5000;
const healthy = [{ at: BEAT, strength: 1 }];
const weak = [{ at: BEAT, strength: 0.1 }];

/** What a hospital shows that finishes a piece of work every so many milliseconds */
const look = (now: number, everyMilliseconds: number, pulse = 100): Snapshot =>
  ({ now, pulse, beats: Math.floor(now / everyMilliseconds) }) as Snapshot;

function listenFor(milliseconds: number, hospital: (now: number) => Snapshot): number[] {
  const heart = new Heart();
  const times: number[] = [];
  for (let now = 0; now <= milliseconds; now += 50) {
    const beat = heart.listen(hospital(now));
    if (beat) times.push(beat.at);
  }
  return times;
}

describe('the heart of the hospital', () => {
  it('beats steadily, a bit more than once in a second, while work gets done', () => {
    const times = listenFor(20_000, (now) => look(now, 250));
    const rests = times.slice(1).map((time, index) => time - times[index]);
    expect(times.length).toBeGreaterThan(20);
    expect(Math.max(...rests) - Math.min(...rests)).toBeLessThanOrEqual(50);
  });

  it('does not beat faster when more work gets done than usual', () => {
    expect(listenFor(20_000, (now) => look(now, 50)).length).toBe(
      listenFor(20_000, (now) => look(now, 250)).length,
    );
  });

  it('waits for work when there is little of it, so the line stumbles', () => {
    expect(listenFor(20_000, (now) => look(now, 4000, 20))).toEqual([
      4000, 8000, 12_000, 16_000, 20_000,
    ]);
  });

  it('stands still when nothing gets done any more', () => {
    const stopsAfterFiveSeconds = (now: number) => ({
      ...look(now, 500),
      beats: Math.min(10, Math.floor(now / 500)),
    });
    expect(listenFor(20_000, stopsAfterFiveSeconds).at(-1)).toBeLessThan(6000);
  });
});

describe('the pulse line', () => {
  it('is flat without beats', () => {
    expect(lineAt([], BEAT)).toBe(0);
    expect(lineAt(healthy, BEAT + 2000)).toBe(0);
  });

  it('has the small waves of a healthy beat before and after its peak', () => {
    const [small, peak, late] = [-170, 0, 250].map((after) => lineAt(healthy, BEAT + after));
    expect(peak).toBeGreaterThan(0.9);
    expect(small).toBeGreaterThan(0.08);
    expect(late).toBeGreaterThan(small);
    expect(late).toBeLessThan(0.5);
  });

  it('is lower and broader when little work gets done', () => {
    expect(lineAt(weak, BEAT)).toBeLessThan(0.6);
    expect(lineAt(weak, BEAT + 60)).toBeGreaterThan(lineAt(healthy, BEAT + 60));
  });
});
