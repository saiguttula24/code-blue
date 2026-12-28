import type { Beat } from './heartbeat';
import { Pen } from './pen';

/** Remembers where the pen was, and with which ink */
class Paper {
  strokes: { color: string; places: [x: number, y: number][] }[] = [];
  strokeStyle = '';
  beginPath = () => void this.strokes.push({ color: this.strokeStyle, places: [] });
  lineTo = (x: number, y: number) => void this.strokes.at(-1)!.places.push([x, y]);
  moveTo = this.lineTo;
  quadraticCurveTo = (_: number, __: number, x: number, y: number) => this.lineTo(x, y);
  scale = () => undefined;
  stroke = () => undefined;
  clearRect = () => undefined;
}

const [WIDTH, HEIGHT] = [1000, 100];
let resize: () => void;
let show: (entries: { isIntersecting: boolean }[]) => void;
let nextFrame: () => void;

/** A pen on paper of 1000 pixels. With 5 pixels for a millimeter it needs 8 seconds from left to right. */
function setUp(beats: Beat[] = []) {
  const paper = new Paper();
  const canvas = document.createElement('canvas');
  Object.defineProperties(canvas, {
    clientWidth: { value: WIDTH },
    clientHeight: { value: HEIGHT },
  });
  canvas.getContext = (() => paper) as never;
  canvas.style.cssText = '--mm: 5px; --stroke: 2px; --edge: 40px; --ink: black; --blue: blue;';
  document.body.append(canvas);
  const clock = { now: 20_000 };
  const tip = document.createElement('span');
  const pen = new Pen(canvas, tip, () => ({ beats, now: clock.now }));
  pen.run(new AbortController().signal);
  show([{ isIntersecting: true }]);
  resize();
  const pass = (milliseconds: number) => {
    paper.strokes = [];
    for (let passed = 0; passed < milliseconds; passed += 100) {
      clock.now += 100;
      nextFrame();
    }
  };
  return { paper, pen, tip, clock, pass };
}
const places = ({ strokes }: Paper) => strokes.flatMap(({ places }) => places);

describe('the pen of the pulse line', () => {
  beforeEach(() => {
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(tell: () => void) {
          resize = tell;
        }
        observe() {}
        disconnect() {}
      },
    );
    vi.stubGlobal(
      'IntersectionObserver',
      class {
        constructor(tell: typeof show) {
          show = tell;
        }
        observe() {}
        disconnect() {}
      },
    );
    vi.stubGlobal('requestAnimationFrame', (draw: () => void) => void (nextFrame = draw));
  });
  afterEach(() => void vi.unstubAllGlobals());

  it('starts on paper on which the last seconds have been written already', () => {
    const { paper } = setUp([{ at: 18_000, strength: 1 }]);
    const written = places(paper);
    expect(Math.min(...written.map(([x]) => x))).toBe(0);
    expect(Math.max(...written.map(([x]) => x))).toBeCloseTo(WIDTH);
    // The peak was two seconds ago, so it stands 250 pixels before the pen.
    const [peak] = [...written].sort(([, one], [, other]) => one - other);
    expect(peak[0]).toBeCloseTo(WIDTH * 0.6 - 250, 0);
  });

  it('goes 25 millimeters in a second', () => {
    const { paper, pass } = setUp();
    pass(1000);
    const xs = places(paper).map(([x]) => x);
    expect(Math.max(...xs) - Math.min(...xs)).toBeCloseTo(125);
  });

  it('starts again on the left when it comes to the end of the paper', () => {
    const { paper, pass } = setUp();
    pass(4000);
    pass(1000);
    expect(Math.max(...places(paper).map(([x]) => x))).toBeLessThan(WIDTH * 0.35);
  });

  it('writes blue from the moment of the alarm on, and leaves what was written before', () => {
    const { paper, pen, pass } = setUp();
    pass(1000);
    pen.write('--blue');
    pass(1000);
    expect(new Set(paper.strokes.map(({ color }) => color))).toEqual(new Set(['blue']));
    paper.strokes = [];
    resize();
    expect(new Set(paper.strokes.map(({ color }) => color))).toEqual(new Set(['black', 'blue']));
  });

  it('begins next to the thread of the case file while it is tied to it', () => {
    const { paper, pen, pass } = setUp();
    pen.tie(true);
    pass(8000);
    const line = paper.strokes.flatMap(({ places }) => places.map(([x]) => x));
    expect(Math.min(...line)).toBeGreaterThanOrEqual(40 + 3 * 5);
  });

  it('does not catch up after a long pause', () => {
    const { paper, clock, pass } = setUp();
    clock.now += 60_000;
    pass(200);
    const xs = places(paper).map(([x]) => x);
    expect(Math.max(...xs) - Math.min(...xs)).toBeLessThan(30);
  });
});
