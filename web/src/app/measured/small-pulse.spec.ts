import { drawSmallPulse, WIDTH } from './small-pulse';

const endOf = (path: string) => Number(path.match(/H([\d.]+)$/)?.[1]);

describe('the small pulse of a measured run', () => {
  it('comes back when the hospital was repaired', () => {
    const { trouble, after } = drawSmallPulse(30, 120);
    expect(after).toContain('L');
    expect(after.startsWith(`M${endOf(trouble)} `)).toBe(true);
  });

  it('is flat for longer when the repair took longer', () => {
    expect(endOf(drawSmallPulse(90, 120).trouble)).toBeGreaterThan(
      endOf(drawSmallPulse(30, 120).trouble),
    );
  });

  it('stays flat to the end when the hospital was not repaired', () => {
    const { trouble, after } = drawSmallPulse(undefined, 120);
    expect(trouble).not.toContain('L');
    expect(endOf(trouble)).toBe(WIDTH);
    expect(after).toBe('');
  });
});
