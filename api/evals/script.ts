import type { SqlJsStatic } from 'sql.js';
import type { Measuring } from '../src/contract';
import type { Case } from './cases';
import { carryOut, openBroken } from './play';

// What many teams have instead of an engineer at night: a script that starts again whatever is red. The AI has to be better than this.

const LONGEST = 180 * 1000;
const BETWEEN_LOOKS = 5000;
/** The share of requests that fail */
const RED = 0.1;

export function playScript(wanted: Case, sqlite: SqlJsStatic): Measuring['script'][number] {
  const hospital = openBroken(wanted, sqlite), { now: calledAt, alarms } = hospital.snapshot();
  const isDone = () => hospital.check().isHealthy;
  while (!isDone() && hospital.snapshot().now - calledAt < LONGEST) {
    const red = hospital.snapshot().services.filter(({ state, errors }) => state !== 'running' || errors > RED);
    for (const { name } of red) carryOut(hospital, { tool: 'restart', args: { service: name } });
    hospital.run(BETWEEN_LOOKS);
  }
  const { isHealthy, harm } = hospital.check(), since = alarms[0]?.since ?? calledAt;
  return { id: wanted.id, isRepaired: isHealthy && harm.length === 0, seconds: Math.round((hospital.snapshot().now - since) / 1000) };
}
