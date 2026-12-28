// Talks to the AI model. Cloudflare Workers AI understands the widely used "chat completions" format, and so do most other
// providers: AI_API_URL and AI_MODEL switch to another one, or to the stand-in in scripts/stand-in.ts.

import type { FunctionDefinition } from './prompt';

export interface ChatMessage {
  role: 'system' | 'user';
  content: string;
}

export interface ModelReply {
  /** The arguments of the function as JSON, or what the model has written instead of calling it */
  text: string;
  model: string;
  inputTokens: number;
  outputTokens: number;
  /** What the reply cost, in Cloudflare's units ("neurons") */
  units: number;
}

/** The model has to answer by calling this one function. */
export type AskModel = (messages: ChatMessage[], answerWith: FunctionDefinition, signal?: AbortSignal) => Promise<ModelReply>;

/** Cloudflare's free amount for today is gone. It starts again at midnight UTC. */
export class FreeUsageUsedUp extends Error {}

// The first one answers. The second one steps in when the first is slow, overloaded, gone or no longer free: Cloudflare changes its models from time to time.
export const MODELS = ['@cf/zai-org/glm-4.7-flash', '@cf/google/gemma-4-26b-a4b-it'];
/** Decides much better, and costs six times as much */
export const STRONGER_MODEL = '@cf/openai/gpt-oss-120b';

/** These models would think for up to a minute before they answer. People are waiting, and the engineer can look again in the next step. */
const WITHOUT_THINKING = { chat_template_kwargs: { enable_thinking: false } };
const OPTIONS: Record<string, object> = {
  '@cf/zai-org/glm-4.7-flash': WITHOUT_THINKING,
  '@cf/google/gemma-4-26b-a4b-it': WITHOUT_THINKING,
  // Always thinks. It does not know how to be forced to a function, but it uses the only one that there is.
  [STRONGER_MODEL]: { reasoning_effort: 'low', tool_choice: undefined, max_tokens: 1500 },
};

// Units per million input and output tokens: developers.cloudflare.com/workers-ai/platform/pricing, December 27, 2026
const UNITS: Record<string, [input: number, output: number]> = {
  '@cf/zai-org/glm-4.7-flash': [5500, 36400],
  '@cf/google/gemma-4-26b-a4b-it': [9091, 27273],
  [STRONGER_MODEL]: [31818, 68182],
};
// A model that is not in the list counts as an expensive one, so the daily limit still holds.
const UNKNOWN_UNITS: [input: number, output: number] = [40000, 120000];

/** In dollars for a token: 1,000 units cost 0.011. The gateway does not know the price of every model, and would leave such a model out of its limit. */
function writePrice(model: string): string {
  const [input, output] = UNITS[model] ?? UNKNOWN_UNITS;
  return JSON.stringify({ per_token_in: (input * 0.011) / 1e9, per_token_out: (output * 0.011) / 1e9 });
}

export function countUnits(model: string, inputTokens: number, outputTokens: number): number {
  const [input, output] = UNITS[model] ?? UNKNOWN_UNITS;
  return (inputTokens * input + outputTokens * output) / 1e6;
}

/** 3036 and 4006: the account has no units left. 2045: the spend limit of the gateway is reached. The text also contains random ids, so only this field counts. */
const USED_UP = /"code":\s*(?:2045|3036|4006)\b/;
/** A decision has about 150. */
const MAX_TOKENS = 400;
const TIMEOUT = 25 * 1000;
/** Usually an answer takes two to five seconds. Whoever asks two models pays for both. */
const PATIENCE = 10 * 1000;
const RETRY_AFTER = 1000;
/** About as long as a run. Not every step of it should wait for a model that is slow or gone, but the next run can try it again. */
const REST = 60 * 1000;

function getApiUrl(): string | undefined {
  if (process.env.AI_API_URL) return process.env.AI_API_URL.replace(/\/+$/, '');
  const account = process.env.CLOUDFLARE_ACCOUNT_ID;
  return account && `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(account)}/ai/v1`;
}

/** Without the settings the website works as well, but only plays saved runs. A stand-in needs no token. */
export function isModelAvailable(): boolean {
  return !!process.env.AI_API_URL || (!!process.env.CLOUDFLARE_ACCOUNT_ID && !!process.env.CLOUDFLARE_API_TOKEN);
}

const getModels = () => (process.env.AI_MODEL ? [process.env.AI_MODEL] : MODELS);

const wait = (time: number) => new Promise((resolve) => setTimeout(resolve, time));

/** Whether an answer needs longer than this. A failure is no answer, but it is not late either. */
const isLate = (answer: Promise<unknown>, patience: number) => new Promise<boolean>((resolve) => {
  const timer = setTimeout(() => resolve(true), patience);
  const settle = () => {
    clearTimeout(timer);
    resolve(false);
  };
  answer.then(settle, settle);
});

/** Asks the first model. If it fails or takes long, the next one gets the same question, and the faster answer counts. */
export function createModel(models = getModels(), patience = PATIENCE): AskModel {
  const restsUntil = new Map<string, number>();
  const isResting = (model: string) => (restsUntil.get(model) ?? 0) > Date.now();
  const rest = (model: string) => void restsUntil.set(model, Date.now() + REST);

  return async (messages, answerWith, signal) => {
    const finished = new AbortController();
    const stop = signal ? AbortSignal.any([signal, finished.signal]) : finished.signal;

    const ask = async ([model, ...others]: string[]): Promise<ModelReply> => {
      if (!model) throw new Error('There is no model to ask');
      const answer = askOne(model, messages, answerWith, stop);
      if (others.length > 0 && (await isLate(answer, patience))) {
        console.error(`The AI model ${model} takes long. The next model gets the same question.`);
        const reply = await Promise.any([answer, ask(others)]).catch(({ errors }: AggregateError) => {
          throw errors.find((error) => error instanceof FreeUsageUsedUp) ?? errors[0];
        });
        if (reply.model !== model) rest(model);
        // The slower one has read the question as well, and Cloudflare counts that
        const [slower = model] = [model, ...others].filter((name) => name !== reply.model);
        return { ...reply, units: reply.units + countUnits(slower, reply.inputTokens, 0) };
      }
      return answer.catch((error: Error) => {
        if (others.length === 0 || stop.aborted || error instanceof FreeUsageUsedUp) throw error;
        console.error(`${error.message}. The next model takes over.`);
        rest(model);
        return ask(others);
      });
    };

    try {
      return await ask([...models.filter((model) => !isResting(model)), ...models.filter(isResting)]);
    } finally {
      finished.abort();
    }
  };
}

async function askOne(model: string, messages: ChatMessage[], answerWith: FunctionDefinition, signal: AbortSignal): Promise<ModelReply> {
  const body = JSON.stringify({
    model, messages, temperature: 0.2, max_tokens: MAX_TOKENS,
    tools: [{ type: 'function', function: answerWith }], tool_choice: { type: 'function', function: { name: answerWith.name } }, ...OPTIONS[model],
  });
  const token = process.env.CLOUDFLARE_API_TOKEN;
  // An AI Gateway can stop everything at a spend limit, for all projects of the account together.
  const gateway = process.env.CLOUDFLARE_GATEWAY;

  for (let attempt = 1; ; attempt++) {
    let response: Response, text: string;
    try {
      response = await fetch(`${getApiUrl()}/chat/completions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(token && { Authorization: `Bearer ${token}` }), ...(gateway && { 'cf-aig-gateway-id': gateway, 'cf-aig-custom-cost': writePrice(model) }) },
        body,
        signal: AbortSignal.any([signal, AbortSignal.timeout(TIMEOUT)]),
      });
      text = await response.text();
    } catch (error) {
      if (signal.aborted) throw error;
      // The reason, for example a refused connection, is hidden in the cause.
      const reason = error instanceof Error && error.cause instanceof Error ? error.cause : error;
      throw new Error(`The AI model ${model} cannot be reached: ${reason instanceof Error ? reason.message : reason}`);
    }

    const completion = response.ok && parse(text);
    if (completion) return readReply(completion, model);
    if (response.status === 429 && USED_UP.test(text)) throw new FreeUsageUsedUp('The free usage for today is used up');
    const isBusy = response.status === 429 || response.status >= 500;
    if (!isBusy || attempt === 2) throw new Error(`The AI model ${model} answered with ${response.status}: ${text.slice(0, 300)}`);
    await wait(RETRY_AFTER);
    signal.throwIfAborted();
  }
}

interface Completion {
  choices?: { message?: { content?: string | null; tool_calls?: { function?: { arguments?: unknown } }[] | null } }[];
  usage?: { prompt_tokens?: number; completion_tokens?: number };
}

/** Nothing if the answer was cut off, or came from something in between */
function parse(text: string): Completion | undefined {
  try {
    return (JSON.parse(text) as Completion | null) ?? undefined;
  } catch {
    return undefined;
  }
}

function readReply({ choices, usage }: Completion, model: string): ModelReply {
  const message = choices?.[0]?.message, written = message?.tool_calls?.[0]?.function?.arguments;
  const inputTokens = usage?.prompt_tokens ?? 0, outputTokens = usage?.completion_tokens ?? 0;
  return {
    // Some models send the arguments as an object instead of as text
    text: written === undefined ? message?.content ?? '' : typeof written === 'string' ? written : JSON.stringify(written),
    model, inputTokens, outputTokens, units: countUnits(model, inputTokens, outputTokens),
  };
}
