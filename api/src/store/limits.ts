import { createHmac } from 'node:crypto';
import type { Outcome, Status } from '../contract';
import type { Pass } from './pass';
import type { Store } from './store';

export const RUNS_PER_DAY = 2;
/** The AI decides at most 12 steps. The others are for a connection that breaks off. */
const STEPS_PER_RUN = 16;
/** Nobody breaks this much by hand. The limit keeps a script from making up the totals. */
const OUTCOMES_PER_DAY = 40;
/** Cloudflare gives 10,000 free units a day to the whole account. A run uses about 90, so most is left to other projects. */
const UNITS_PER_DAY = 2000;
/** A run that has begun may use a little more, so that nobody is left alone with a broken hospital. */
const SPARE_UNITS = 200;
/** Enough for the longest run. Without it, one visitor could use up the day of everybody with made-up case files. */
const UNITS_PER_RUN = 330;
/** The highest price of an answer: the instructions, 6,500 bytes about the case of which none can be more than a token, and 400 tokens back. Usually it is about 13. */
const UNITS_PER_ANSWER = 60;
/** Cloudflare refuses when the account has no units left. After an hour it is worth another try, because the account can get a new plan at any time. */
const PAUSE = 60 * 60 * 1000;

export interface Limits {
  /** Addresses are only stored scrambled, and differently every day. */
  nameVisitor(address: string): string;
  /** How many live runs this visitor can still start today */
  getLeft(visitor: string): Promise<number>;
  /** Counts a run. Returns how many are left after it, or undefined if there was none left. */
  takeRun(visitor: string): Promise<number | undefined>;
  /** For a run that failed, which is not the visitor's fault. Works once for every run. */
  giveBack(pass: Pass): Promise<void>;
  /** Whether this run may ask the AI once more, after it has done this many steps */
  takeStep(pass: Pass, done: number): Promise<boolean>;
  /** Whether all visitors together have used the share of this project for today */
  isUsedUp(): Promise<boolean>;
  /** Takes the highest price of an answer before the AI is asked, because many can ask at the same moment. Says whose share is used up, if one is. */
  takeUnits(pass: Pass): Promise<'day' | 'run' | undefined>;
  /** Gives back what the answer did not cost. */
  returnUnits(pass: Pass, used: number): Promise<void>;
  /** Cloudflare says that the account has no units left, so nobody has to try again for an hour. */
  setUsedUp(): Promise<void>;
  /** Counts how a run has ended. False if this visitor has sent too many today. */
  countOutcome(visitor: string, outcome: Outcome): Promise<boolean>;
  /** Since the page is online */
  getTotals(): Promise<Pick<Status, 'broken' | 'repaired'>>;
}

function getUnitsPerDay(): number {
  const wanted = process.env.AI_UNITS_PER_DAY?.trim();
  return wanted && Number(wanted) >= 0 ? Number(wanted) : UNITS_PER_DAY;
}

/** The day ends at midnight UTC, when Cloudflare's free amount starts again. */
export function createLimits(store: Store, secret: string, now: () => Date): Limits {
  const getDay = () => now().toISOString().slice(0, 10);
  const getMidnight = () => {
    const midnight = new Date(now());
    midnight.setUTCHours(24, 0, 0, 0);
    return midnight;
  };
  const getUnitsKey = () => `ai units ${getDay()}`;
  const REFUSED = 'refused by Cloudflare';
  const addUnits = ({ run, until }: Pass, units: number) => Promise.all([
    store.add(getUnitsKey(), units, getMidnight()), store.add(`units ${run}`, units, new Date(until)),
  ]);

  return {
    nameVisitor: (address) => createHmac('sha256', secret).update(`visitor ${getDay()} ${address}`).digest('hex'),
    getLeft: async (visitor) => Math.max(RUNS_PER_DAY - (await store.read(`runs ${visitor}`)), 0),
    async takeRun(visitor) {
      const count = await store.add(`runs ${visitor}`, 1, getMidnight());
      if (count <= RUNS_PER_DAY) return RUNS_PER_DAY - count;
      await store.add(`runs ${visitor}`, -1, getMidnight());
      return undefined;
    },
    async giveBack({ run, visitor }) {
      if ((await store.add(`given back ${run}`, 1, getMidnight())) === 1) await store.add(`runs ${visitor}`, -1, getMidnight());
    },
    async takeStep({ run, until }, done) {
      const asked = await store.add(`steps ${run}`, 1, new Date(until));
      // A run cannot have more steps than it has asked for.
      return asked <= STEPS_PER_RUN && done < asked;
    },
    async isUsedUp() {
      const [units, refused] = await Promise.all([store.read(getUnitsKey()), store.read(REFUSED)]);
      return units >= getUnitsPerDay() || refused > 0;
    },
    async takeUnits(pass) {
      const [today, inRun] = await addUnits(pass, UNITS_PER_ANSWER);
      const usedUp = today > getUnitsPerDay() + SPARE_UNITS ? 'day' : inRun > UNITS_PER_RUN ? 'run' : undefined;
      if (usedUp) await addUnits(pass, -UNITS_PER_ANSWER);
      return usedUp;
    },
    returnUnits: async (pass, used) => void (await addUnits(pass, used - UNITS_PER_ANSWER)),
    setUsedUp: async () => void (await store.add(REFUSED, 1, new Date(now().getTime() + PAUSE))),
    async countOutcome(visitor, { kind, isRepaired }) {
      if ((await store.add(`outcomes ${visitor}`, 1, getMidnight())) > OUTCOMES_PER_DAY) return false;
      await Promise.all([store.add(`broken, ${kind}`, 1), ...(isRepaired ? [store.add(`repaired, ${kind}`, 1)] : [])]);
      return true;
    },
    async getTotals() {
      const add = async (what: string) => (await store.read(`${what}, live`)) + (await store.read(`${what}, saved`));
      const [broken, repaired] = await Promise.all([add('broken'), add('repaired')]);
      return { broken, repaired };
    },
  };
}
