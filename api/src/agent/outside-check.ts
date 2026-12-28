import type { Check, Step } from '../contract';

// Whether a repair has helped, and whether everything works again, is not for the AI to say. A check looks at the hospital from outside.

/** After a right repair the numbers in the problems fall by a quarter within this time, again and again. Measured: 98 of 100 times. */
const PATIENCE = 5 * 1000;
const CLEARLY_BETTER = 0.75;
const MOMENT = 500;

const CONTENT = 'The check from outside finds nothing wrong any more.';
const LESS = 'The check from outside finds less than before, but still:';
const SAME = 'The check from outside still finds:';

export const isContent = ({ isHealthy, harm }: Check) => isHealthy && harm.length === 0;

/** How much there is to complain about: 'Check-in: 7 of 10 people cannot be checked in' weighs more than one with 2 of 10. */
const weigh = ({ problems }: Check) => problems.reduce((sum, problem) => sum + Number(/\d+/.exec(problem)?.[0] ?? 0), problems.length);

export const isBetter = (after: Check, before: Check) => after.isHealthy || weigh(after) <= weigh(before) * CLEARLY_BETTER;

interface Watched {
  look: () => Promise<Check>;
  now: () => number;
  wait: (milliseconds: number) => Promise<unknown>;
}

/** People who have waited are not all helped in the first second. So it looks again and again as long as things get clearly better. */
export async function checkPatiently({ look, now, wait }: Watched): Promise<Check> {
  let check = await look(), best = check, betterAt = now();
  while (!check.isHealthy && now() - betterAt < PATIENCE) {
    await wait(MOMENT);
    check = await look();
    if (!isBetter(check, best)) continue;
    best = check;
    betterAt = now();
  }
  return check;
}

export function describeCheck(check: Check, before?: Check): string {
  const { isHealthy, problems, harm } = check;
  if (harm.length > 0) return `${SAME}\n- Harm that you cannot repair, so call a person: ${harm.join(' ')}`;
  return isHealthy ? CONTENT : `${before && isBetter(check, before) ? LESS : SAME}\n${problems.map((problem) => `- ${problem}`).join('\n')}`;
}

/**
 * Understands its own words: what the check has said at the end of this step. Nothing if there was no check.
 * Only a whole line counts. A stranger can type the same words, but in a log they stand behind other ones.
 */
export function readCheck({ result }: Pick<Step, 'result'>): 'content' | 'better' | 'same' | undefined {
  const lines = result.split('\n');
  return lines.includes(CONTENT) ? 'content' : lines.includes(LESS) ? 'better' : lines.includes(SAME) ? 'same' : undefined;
}
