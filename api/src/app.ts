import { randomBytes } from 'node:crypto';
import express, { type Express, type NextFunction, type Request, type Response } from 'express';
import { createDecide } from './agent/decide';
import { createModel, FreeUsageUsedUp, isModelAvailable, type AskModel } from './agent/model';
import { readCaseFile } from './agent/read-case';
import { isObject } from './agent/text';
import { ROUTINE } from './agent/tools';
import type { NewRun, Outcome, Problem, Status } from './contract';
import { createLimits, RUNS_PER_DAY } from './store/limits';
import { createMemoryStore } from './store/memory-store';
import { createMongoStore } from './store/mongo-store';
import { createPasses, type Pass } from './store/pass';
import type { Store } from './store/store';

/** People watch while the engineer thinks. After this time the page may try once more. */
const LONGEST_STEP = 35 * 1000;

/** Everything the API needs from the rest of the project. Tests bring their own. */
export interface Services {
  store: Store;
  isModelAvailable: () => boolean;
  askModel: AskModel;
  /** Signs the passes and scrambles the addresses */
  secret: string;
  now: () => Date;
}

/** An answer other than success. The text is written for the visitor. */
class Refusal extends Error {
  constructor(readonly status: number, readonly reason: Problem['reason'], message: string) {
    super(message);
  }
}

const notAvailable = () => new Refusal(503, 'not-available', 'The live engineer is not set up on this server. You can still watch the saved runs.');
const usedUp = () => new Refusal(503, 'used-up',
  'The free amount of AI for today is used up. It starts again at midnight UTC. Until then you can watch the saved runs.');
const runIsOver = () => new Refusal(429, 'limit', 'This run has used up its share of the AI. Please start a new one.');
const badRequest = (message: string, status = 400) => new Refusal(status, 'bad-request', message);

/** Visitors are told apart by their address. Vercel overwrites this header, so nobody can pretend to be somebody else. Any other host has to do the same. */
function getAddress(req: Request): string {
  const forwarded = String(req.headers['x-forwarded-for'] ?? '').split(',')[0]?.trim();
  return forwarded || req.ip || 'unknown';
}

function readOutcome(body: unknown): Outcome {
  const { kind, isRepaired } = isObject(body) ? body : {};
  const isKnown = (kind === 'live' || kind === 'saved') && typeof isRepaired === 'boolean';
  if (!isKnown) throw badRequest('Send how the run has ended: { "kind": "live" or "saved", "isRepaired": true or false }.');
  return { kind, isRepaired };
}

export function createApp({ store, askModel, secret, now, ...services }: Services): Express {
  const limits = createLimits(store, secret, now), passes = createPasses(secret, now);

  /** The AI for one run. It pays before it asks, and an answer is finished and counted even if the visitor does not wait for it. */
  const askFor = (pass: Pass): AskModel => async (...request) => {
    const emptyShare = await limits.takeUnits(pass);
    if (emptyShare) throw emptyShare === 'day' ? usedUp() : runIsOver();
    let units = 0;
    try {
      const reply = await askModel(...request);
      units = reply.units;
      return reply;
    } finally {
      await limits.returnUnits(pass, units).catch((error) => console.error('Error counting the units:', error));
    }
  };

  const nameVisitor = (req: Request) => limits.nameVisitor(getAddress(req));
  const app = express();
  app.disable('x-powered-by');
  app.use((req, res, next) => {
    res.set('Cache-Control', 'no-store');
    // Another website can let the browsers of its visitors send anything here but JSON, and would use up their live runs.
    if (req.method === 'POST' && !req.is('json')) throw badRequest('Send the request as JSON.', 415);
    next();
  });
  // A case file with 13 steps has up to 40 KB.
  app.use(express.json({ limit: '64kb' }));

  app.get('/api/status', async (req, res) => {
    try {
      const [isUsedUp, left, totals] = await Promise.all([limits.isUsedUp(), limits.getLeft(nameVisitor(req)), limits.getTotals()]);
      res.json({ available: services.isModelAvailable() && !isUsedUp, left, ...totals } satisfies Status);
    } catch (error) {
      // Nobody can count without the store, so there are only saved runs.
      console.error('Error reading the limits:', error);
      res.json({ available: false, left: 0, broken: 0, repaired: 0 } satisfies Status);
    }
  });

  app.post('/api/runs', async (req, res) => {
    if (!services.isModelAvailable()) throw notAvailable();
    if (await limits.isUsedUp()) throw usedUp();
    const visitor = nameVisitor(req), left = await limits.takeRun(visitor);
    if (left === undefined) {
      throw new Refusal(429, 'limit', `You have used your ${RUNS_PER_DAY} live runs for today. New ones come tomorrow. Until then you can watch the saved runs.`);
    }
    res.status(201).json({ pass: passes.issue(visitor), left } satisfies NewRun);
  });

  app.post('/api/steps', async (req, res) => {
    if (!services.isModelAvailable()) throw notAvailable();
    const sent = isObject(req.body) ? req.body : {}, pass = passes.read(sent.pass), file = readCaseFile(sent.file);
    if (!pass) throw badRequest('This run is over. Please start a new one.', 403);
    if (!file) throw badRequest('This case file cannot come from a run. Please start a new one.');
    // The code has done the routine before the AI is asked for the first time.
    if (!(await limits.takeStep(pass, file.steps.length - ROUTINE.length))) throw runIsOver();
    try {
      res.json(await createDecide(askFor(pass))(file, AbortSignal.timeout(LONGEST_STEP)));
    } catch (error) {
      if (error instanceof Refusal) throw error;
      await limits.giveBack(pass);
      if (error instanceof FreeUsageUsedUp) {
        await limits.setUsedUp();
        throw usedUp();
      }
      console.error('Error deciding a step:', error);
      throw new Refusal(502, 'failed', 'The AI does not answer. This run does not count towards your limit, so please try again in a moment.');
    }
  });

  app.post('/api/outcomes', async (req, res) => {
    const outcome = readOutcome(req.body);
    if (!(await limits.countOutcome(nameVisitor(req), outcome))) throw new Refusal(429, 'limit', 'That is enough for today. More runs are not counted.');
    res.status(204).end();
  });

  app.use(() => {
    throw badRequest('This address does not exist.', 404);
  });

  app.use((error: { status?: number; type?: string }, req: Request, res: Response, next: NextFunction) => {
    if (res.headersSent) return next(error);
    const answer = ({ status, reason, message: text }: Refusal) => res.status(status).json({ reason, text } satisfies Problem);
    if (error instanceof Refusal) return answer(error);
    if (error.type === 'entity.too.large') return answer(badRequest('This is too much for one run.', 413));
    if (error.status && error.status < 500) return answer(badRequest('The request is not valid.', error.status));
    console.error(`Error answering ${req.method} ${req.path}:`, error);
    return answer(new Refusal(500, 'failed', 'Something went wrong. Please try again in a moment.'));
  });

  return app;
}

// Vercel starts the app from this file. The database waits for the first request that needs it.
export default createApp({
  isModelAvailable, askModel: createModel(), now: () => new Date(),
  store: process.env.MONGODB_URI ? createMongoStore(process.env.MONGODB_URI) : createMemoryStore(),
  // All servers of this project share it, and it is not in the database.
  secret: process.env.CLOUDFLARE_API_TOKEN || process.env.MONGODB_URI || randomBytes(32).toString('hex'),
});
