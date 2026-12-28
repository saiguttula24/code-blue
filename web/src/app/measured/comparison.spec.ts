import { drawShare } from './comparison';

const beatsOf = (path: string) => path.match(/L/g)?.length ?? 0;
const [startOf, endOf] = [/^M([\d.]+)/, /H([\d.]+)$/].map(
  (place) => (path: string) => Number(place.exec(path)?.[1]),
);

describe('the comparison', () => {
  it('draws a beat for every repaired breakdown and a flat line for the others', () => {
    const { beating, flat } = drawShare(6, 8);
    expect(beatsOf(beating) / beatsOf(drawShare(1, 8).beating)).toBe(6);
    expect(beatsOf(flat)).toBe(0);
    expect(endOf(beating)).toBe(startOf(flat));
    expect(endOf(beating) / endOf(flat)).toBeCloseTo(6 / 8);
  });

  it('is flat from the beginning when nothing was repaired', () => {
    expect(beatsOf(drawShare(0, 8).beating)).toBe(0);
    expect(startOf(drawShare(0, 8).flat)).toBe(0);
  });
});
