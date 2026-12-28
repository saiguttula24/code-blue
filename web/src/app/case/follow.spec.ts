import { isFollowing } from './follow';

const END = 1000;
const at = (top: number, end = END) => ({ top, end });

describe('a case file that grows', () => {
  it('keeps its newest step in view', () => {
    expect(isFollowing(true, at(900), at(940))).toBe(true);
  });

  it('goes on following while it still scrolls down to a long new step', () => {
    expect(isFollowing(true, at(300, 600), at(500))).toBe(true);
  });

  it('leaves somebody alone who scrolls back', () => {
    expect(isFollowing(true, at(1000), at(800))).toBe(false);
  });

  it('does not follow again only because that person reads on', () => {
    expect(isFollowing(false, at(400), at(600))).toBe(false);
  });

  it('follows again when the end is in view', () => {
    expect(isFollowing(false, at(800), at(980))).toBe(true);
  });

  it('goes on following when the phone is turned and everything moves', () => {
    expect(isFollowing(true, at(1000), at(420, 700))).toBe(true);
  });
});
