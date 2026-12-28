import type { Fault, ServiceName } from '../../contract';
import type { House } from '../house';

/** A fault as it is in the menu, with everything that is needed to make it happen */
export interface Breakdown extends Omit<Fault, 'variants'> {
  variants: Variant[];
}

export interface Variant {
  /** The program that is changed. People often feel it somewhere else. */
  at: ServiceName;
  /** What was broken, and what repairs it, one sentence each */
  cause: string;
  repair: string;
  /** Turns a lever that the hospital has anyway */
  turn(house: House): void;
  /** Looks at the same lever. This works without knowing whether anybody has ever turned it. */
  isLeft(house: House): boolean;
}
