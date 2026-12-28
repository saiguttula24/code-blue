/** A new number between 0 and 1 with every call */
export type Random = () => number;

/** Always the same numbers, so that the model never changes */
export function dice(seed: number): Random {
  let state = seed * 7919 + 17;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) | 0;
    return ((state >>> 8) % 65536) / 65536;
  };
}
