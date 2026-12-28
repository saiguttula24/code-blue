import type { Snapshot } from '../../../../api/src/contract';
import { HospitalLink } from './hospital-link';
import type { News } from './messages';

/** Stands in for the hospital, and tells the page whatever the test wants */
class FakeWorker {
  static last: FakeWorker;
  onmessage?: (event: { data: News }) => void;
  constructor() {
    FakeWorker.last = this;
  }
  postMessage = () => undefined;
  tell = (data: News) => this.onmessage?.({ data });
  show = (now: number) =>
    this.tell({ type: 'view', snapshot: { now } as Snapshot, beats: [], details: undefined });
}

/** A hospital that has opened and shows itself for the first time at this moment of its clock */
function open(link: HospitalLink, now: number): FakeWorker {
  void link.open(1);
  FakeWorker.last.tell({ type: 'directory', faults: [], programs: [] });
  FakeWorker.last.show(now);
  return FakeWorker.last;
}

describe('the clock of the hospital', () => {
  beforeEach(() => {
    vi.stubGlobal('Worker', FakeWorker);
    vi.useFakeTimers({ toFake: ['performance'] });
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('goes on between two views, but not further than the hospital can be', () => {
    const link = new HospitalLink();
    open(link, 20_000);
    vi.advanceTimersByTime(60);
    expect(link.now()).toBe(20_060);
    vi.advanceTimersByTime(5000);
    expect(link.now()).toBe(20_200);
  });

  it('never goes back when a view comes late', () => {
    const link = new HospitalLink();
    const hospital = open(link, 20_000);
    vi.advanceTimersByTime(150);
    expect(link.now()).toBe(20_150);
    hospital.show(20_100);
    expect(link.now()).toBe(20_150);
    vi.advanceTimersByTime(80);
    expect(link.now()).toBe(20_180);
  });

  it('starts again with a new hospital', () => {
    const link = new HospitalLink();
    open(link, 20_000).show(90_000);
    expect(link.now()).toBe(90_000);
    open(link, 20_000);
    expect(link.now()).toBe(20_000);
  });
});
