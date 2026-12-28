import { drawStrip, placeMarks, placeOn, type Strip } from './strip';

const strip: Strip = { from: 1000, to: 11_000, width: 500, rest: 80, rise: 60 };
const peaks = (path: string) => path.match(/ 20(?=L)/g)?.length ?? 0;

describe('the strip of a whole case', () => {
  it('puts a moment where it belongs', () => {
    expect(placeOn(strip, 1000)).toBe(0);
    expect(placeOn(strip, 6000)).toBe(250);
  });

  it('is one straight line if the heart stood still', () => {
    expect(drawStrip(strip, [])).toBe('M0 80H500');
  });

  it('draws every beat of its time, and no other', () => {
    const beats = [500, 2000, 4000, 12_000].map((at) => ({ at, strength: 1 }));
    expect(peaks(drawStrip(strip, beats))).toBe(2);
  });

  it('can be drawn in parts, for ink of different colors', () => {
    const beats = [
      { at: 2000, strength: 1 },
      { at: 8000, strength: 1 },
    ];
    const [before, after] = [
      drawStrip(strip, beats, 1000, 5000),
      drawStrip(strip, beats, 5000, 11_000),
    ];
    expect(before.endsWith('H200')).toBe(true);
    expect(after.startsWith('M200 80')).toBe(true);
    expect(peaks(before) + peaks(after)).toBe(2);
  });

  it('leaves some beats out when there is no room for all of them', () => {
    const beats = Array.from({ length: 200 }, (_, index) => ({
      at: 1000 + index * 50,
      strength: 1,
    }));
    expect(peaks(drawStrip(strip, beats))).toBeLessThan(90);
  });

  it('never draws a beat into the next one', () => {
    const beats = [2000, 2140, 2280].map((at) => ({ at, strength: 1 }));
    const places = [...drawStrip(strip, beats).matchAll(/[HL]([\d.]+)/g)].map(([, x]) => Number(x));
    expect(places).toEqual([...places].sort((one, other) => one - other));
  });
});

describe('the marks on the strip', () => {
  it('stand in one row if there is room', () => {
    expect(
      placeMarks(
        [
          { at: 0, width: 80 },
          { at: 200, width: 80 },
        ],
        500,
      ),
    ).toEqual([
      { row: 0, isBefore: false },
      { row: 0, isBefore: false },
    ]);
  });

  it('move to another row when their words would cover each other', () => {
    expect(
      placeMarks(
        [
          { at: 0, width: 80 },
          { at: 40, width: 80 },
        ],
        500,
      ).map(({ row }) => row),
    ).toEqual([0, 1]);
  });

  it('turn their words around at the end of the paper', () => {
    expect(placeMarks([{ at: 480, width: 80 }], 500)).toEqual([{ row: 0, isBefore: true }]);
  });
});
