import type { Break, Fault } from '../../contract';
import type { House } from '../house';
import type { Breakdown, Variant } from './fault';
import { expiredCertificate, poisonMessage, tooManyRequests, wrongAddress, wrongClock } from './network';
import { badRelease, crash, memoryLeak, wrongUnits } from './programs';
import { fullDisk, missingIndex, oldPassword, stuckReport } from './records';

/** From the door to the server room */
const BREAKDOWNS: Breakdown[] = [
  badRelease, tooManyRequests, memoryLeak, expiredCertificate, poisonMessage, wrongUnits, crash, wrongAddress,
  missingIndex, fullDisk, stuckReport, oldPassword, wrongClock,
];

export const FAULTS: Fault[] = BREAKDOWNS.map((breakdown) => ({ ...breakdown, variants: breakdown.variants.length }));

export function findVariant({ fault, variant = 0 }: Break): Variant {
  const found = BREAKDOWNS.find(({ id }) => id === fault)?.variants[variant];
  if (!found) throw new RangeError(`There is no variant ${variant} of ${fault}`);
  return found;
}

export function explainBreak(one: Break): { cause: string; repair: string } {
  const { cause, repair } = findVariant(one);
  return { cause, repair };
}

/** All causes of trouble that are in the house right now, whoever brought them in */
export const findCauses = (house: House): Variant[] => BREAKDOWNS.flatMap(({ variants }) => variants.filter((variant) => variant.isLeft(house)));
