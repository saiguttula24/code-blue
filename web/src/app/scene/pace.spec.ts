import { Pace } from './pace';

/** Shows pictures that take as long as the graphics card needs for this sharpness */
function show(pace: Pace, pictures: number, secondsAt: (sharpness: number) => number): void {
  for (let i = 0; i < pictures; i++) pace.add(secondsAt(pace.sharpness));
}

describe('the pace', () => {
  it('leaves everything sharp while the pictures come quickly', () => {
    const pace = new Pace();
    show(pace, 1000, () => 1 / 60);
    expect(pace.sharpness).toBe(1);
  });

  it('does not mind a few slow pictures, for example at the start', () => {
    const pace = new Pace();
    let picture = 0;
    show(pace, 200, () => (picture++ < 12 ? 0.3 : 1 / 60));
    expect(pace.sharpness).toBe(1);
  });

  it('draws fewer pixels until it is quick enough, and stays there', () => {
    const pace = new Pace();
    show(pace, 3000, (sharpness) => 0.03 * sharpness ** 2);
    expect(pace.sharpness).toBeCloseTo(0.8);
  });

  it('becomes sharp again when it was slow only for a while', () => {
    const pace = new Pace();
    show(pace, 100, (sharpness) => 0.05 * sharpness ** 2);
    expect(pace.sharpness).toBeLessThan(1);
    show(pace, 1000, () => 1 / 60);
    expect(pace.sharpness).toBe(1);
  });

  it('goes back when fewer pixels do not help, for example on a screen that saves energy', () => {
    const pace = new Pace();
    show(pace, 1000, () => 1 / 30);
    expect(pace.sharpness).toBe(1);
  });
});
