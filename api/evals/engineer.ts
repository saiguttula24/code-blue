import { answerTo, type Mode } from '../scripts/stand-in';
import { createDecide } from '../src/agent/decide';
import { countUnits, createModel, MODELS, STRONGER_MODEL, type AskModel } from '../src/agent/model';
import type { Decide } from '../src/contract';
import { TITLES, VARIANTS } from './variants';

// Who is measured: the engineer of the website, another model, another way to talk to it, a second opinion, or all of that together.

/** Everything that an engineer has used so far */
export interface Usage {
  answers: number;
  inputTokens: number;
  outputTokens: number;
  units: number;
  /** Milliseconds */
  thinking: number;
  /** Why the AI could not be reached the last time */
  problem?: unknown;
}

export interface Engineer {
  name: string;
  /** For the comparison on the website, which is about the help. Missing if anything else is different as well, such as the model. */
  title?: string;
  decide: Decide;
  usage: Usage;
}

export interface EngineerOptions {
  /** Plays the AI for nothing */
  standIn?: Mode;
  isShown: boolean;
  /** Milliseconds until the second model is asked as well */
  patience?: number;
}

/** About as long as the real AI needs for a step */
const STAND_IN_THINKS = 1500;
const SECOND_OPINION = 'second-opinion';

/** 100 tokens for the frame and one for every 3.75 characters, measured on real requests */
const askStandIn = (mode: Mode): AskModel => async (messages, answerWith) => {
  const text = answerTo(messages, mode), count = (written: string) => Math.round(written.length / 3.75);
  const inputTokens = 100 + count(JSON.stringify(answerWith) + messages.map(({ content }) => content).join('')), outputTokens = count(text);
  return { text, model: 'stand-in', inputTokens, outputTokens, units: countUnits(MODELS[0]!, inputTokens, outputTokens) };
};

/** Prints what the AI reads and answers. The instructions stay the same, so they are printed only once. */
function show(askModel: AskModel): AskModel {
  let isFirst = true;
  return async (messages, ...rest) => {
    const reply = await askModel(messages, ...rest);
    for (const { role, content } of messages) if (role === 'user' || isFirst) console.log(`\n--- ${role}\n${content}`);
    console.log(`\n--- answer (${reply.inputTokens} tokens read, ${reply.outputTokens} written, ${reply.units.toFixed(1)} units, ${reply.model})\n${reply.text}`);
    isFirst = false;
    return reply;
  };
}

/** 'gemma', 'no-runbook', 'glm+second-opinion' or 'gemma+proof'. Whatever is not named stays as it is on the website. */
export function createEngineer(name: string, { standIn, isShown, patience }: EngineerOptions): Engineer {
  const parts = name.split('+'), findModel = (part: string) => MODELS.find((model) => model.includes(part));
  const variant = parts.find((part) => Object.hasOwn(VARIANTS, part)), [first] = parts.flatMap((part) => findModel(part) ?? []);
  const unknown = parts.find((part) => part !== variant && part !== SECOND_OPINION && !findModel(part));
  if (unknown) throw new Error(`Nobody is called ${unknown}. There is ${[...Object.keys(VARIANTS), 'glm', 'gemma', SECOND_OPINION].join(', ')}`);

  const usage: Usage = { answers: 0, inputTokens: 0, outputTokens: 0, units: 0, thinking: 0 };
  const count = (askModel: AskModel): AskModel => {
    const ask = isShown ? show(askModel) : askModel;
    return async (...request) => {
      const reply = await ask(...request);
      usage.answers++;
      usage.inputTokens += reply.inputTokens;
      usage.outputTokens += reply.outputTokens;
      usage.units += reply.units;
      return reply;
    };
  };
  const models = first ? [first, ...MODELS.filter((model) => model !== first)] : undefined;
  const askModel = standIn ? askStandIn(standIn) : createModel(models, patience);
  const askStronger = standIn ? askStandIn('good') : createModel([STRONGER_MODEL]);
  const decide = createDecide(count(askModel), {
    prompt: VARIANTS[variant ?? 'main'],
    askStronger: parts.includes(SECOND_OPINION) ? count(askStronger) : undefined,
  });
  const isUsual = !parts.includes(SECOND_OPINION) && (first === undefined || first === MODELS[0]);
  return {
    name, usage, title: isUsual ? TITLES[variant ?? 'main'] : undefined,
    async decide(...request) {
      try {
        const decided = await decide(...request), thinking = standIn ? STAND_IN_THINKS : decided.thinking;
        usage.thinking += thinking;
        // The loop has tried it once more, and it worked.
        usage.problem = undefined;
        return { ...decided, thinking };
      } catch (error) {
        usage.problem = error;
        throw error;
      }
    },
  };
}
