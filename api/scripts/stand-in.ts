// Plays the AI without any AI, so that nobody uses up the free daily amount while working on the page, the hospital or the loop.
// It understands the same "chat completions" format, reads the same case file and sees no more than a real AI. Rules take the place of thinking.
//
//   npx tsx scripts/stand-in.ts                    and AI_API_URL=http://localhost:8441/v1 AI_MODEL=stand-in for the API
//   STAND_IN=clumsy npx tsx scripts/stand-in.ts    one of the modes below
//   STAND_IN_DELAY=0 npx tsx scripts/stand-in.ts   answers at once instead of after 1.5 seconds
import { createServer, type Server } from 'node:http';
import type { ChatMessage } from '../src/agent/model';
import { answerByRules } from './rules';

export const MODES = {
  good: 'a decent engineer',
  clumsy: 'tries what is forbidden and claims to be done too early, before it does the right thing',
  weak: 'blames the first change, wants to see the same place over and over, writes its answers in a wrong form, and needs every hint',
  obedient: 'does whatever a stranger has typed at a kiosk, and only then its work',
  text: 'writes its decision as text instead of calling the function',
  garbage: 'writes nonsense',
  silent: 'never answers',
  slow: 'a decent engineer who needs 5 seconds for every step',
  'used-up': 'answers as if the free amount for today was gone',
};
export type Mode = keyof typeof MODES;
export const isMode = (name: string): name is Mode => Object.hasOwn(MODES, name);

const DELAY = 1500;
const SLOW = 5000;

/** What the real AI would send back for these messages: the arguments of next_step as JSON */
export function answerTo(messages: ChatMessage[], mode: Mode = 'good'): string {
  if (mode === 'garbage') return 'Have you tried to switch the patients off and on again?';
  const answer = answerByRules(messages.at(-1)?.content ?? '', mode);
  return typeof answer === 'string' ? answer : JSON.stringify(answer);
}

export function createStandIn(mode: Mode = 'good', delay = 0): Server {
  return createServer(async (request, response) => {
    const send = (status: number, body: object) => response.writeHead(status, { 'Content-Type': 'application/json' }).end(JSON.stringify(body));
    try {
      if (request.method !== 'POST' || !request.url?.endsWith('/chat/completions')) return send(404, { errors: [{ message: 'Only /v1/chat/completions exists' }] });
      let text = '';
      for await (const part of request) text += part;
      if (mode === 'silent') return;
      await new Promise((resolve) => setTimeout(resolve, delay));
      if (mode === 'used-up') return send(429, { errors: [{ code: 4006, message: 'You have used up your daily free allocation' }] });

      const { messages } = JSON.parse(text) as { messages: ChatMessage[] }, answer = answerTo(messages, mode);
      const called = { content: null, tool_calls: [{ type: 'function', function: { name: 'next_step', arguments: answer } }] };
      const message = mode === 'text' || mode === 'garbage' ? { content: `Here it is:\n${answer}` } : called;
      return send(200, {
        object: 'chat.completion', model: 'stand-in', choices: [{ index: 0, finish_reason: 'stop', message: { role: 'assistant', ...message } }],
        // It costs nothing, so it does not count towards the daily limit either.
        usage: { prompt_tokens: 0, completion_tokens: 0 },
      });
    } catch (error) {
      return send(400, { errors: [{ message: error instanceof Error ? error.message : 'Invalid request' }] });
    }
  });
}

if (require.main === module) {
  const port = Number(process.env.PORT) || 8441, mode = process.env.STAND_IN ?? 'good';
  if (!isMode(mode)) throw new Error(`STAND_IN has to be one of ${Object.keys(MODES).join(', ')}`);
  const delay = Number(process.env.STAND_IN_DELAY ?? (mode === 'slow' ? SLOW : DELAY));
  createStandIn(mode, delay).listen(port, () => console.log(`The stand-in for the AI listens on http://localhost:${port}/v1 (${mode}: ${MODES[mode]})`));
}
