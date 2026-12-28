import assert from 'node:assert/strict';
import { createServer, type ServerResponse } from 'node:http';
import { afterEach, beforeEach, describe, mock, test } from 'node:test';
import { createModel, FreeUsageUsedUp, isModelAvailable, STRONGER_MODEL, type ChatMessage } from '../src/agent/model';
import { NEXT_STEP } from '../src/agent/prompt';
import { ROLL_BACK } from './helpers/engineers';
import { written } from './helpers/models';
import { listen } from './helpers/server';

interface Asked {
  model: string;
  messages: ChatMessage[];
  tool_choice?: object;
  tools: { function: { name: string } }[];
  chat_template_kwargs?: object;
}
type Handler = (asked: Asked, send: (status: number, body: object | string) => ServerResponse) => unknown;

const GLM = '@cf/zai-org/glm-4.7-flash', GEMMA = '@cf/google/gemma-4-26b-a4b-it';
const messages: ChatMessage[] = [{ role: 'system', content: 'Rules' }, { role: 'user', content: 'The case' }];
const completion = (message: object) => ({ choices: [{ message }], usage: { prompt_tokens: 1000, completion_tokens: 100 } });
const calling = (text: unknown) => completion({ content: null, tool_calls: [{ function: { name: 'next_step', arguments: text } }] });
const answer: Handler = (_asked, send) => send(200, calling(written(ROLL_BACK)));

const saved = { ...process.env };
let close: () => Promise<void>, asked: Asked[], gateways: unknown[][], errors: ReturnType<typeof mock.method>;

/** Stands for Cloudflare. Every model has its own way to answer. */
async function serve(handlers: Record<string, Handler>) {
  asked = [];
  gateways = [];
  const server = createServer(async (request, response) => {
    let text = '';
    for await (const part of request) text += part;
    const body = JSON.parse(text) as Asked;
    asked.push(body);
    gateways.push([request.headers['cf-aig-gateway-id'], request.headers['cf-aig-custom-cost']]);
    await handlers[body.model]!(body, (status, answered) => response.writeHead(status, { 'Content-Type': 'application/json' }).end(typeof answered === 'string' ? answered : JSON.stringify(answered)));
  });
  const { url, ...listening } = await listen(server);
  close = listening.close;
  process.env.AI_API_URL = `${url}/v1/`;
}

beforeEach(() => void (errors = mock.method(console, 'error', () => {})));
afterEach(async () => {
  await close();
  process.env = { ...saved };
  mock.restoreAll();
});

describe('the AI', () => {
  test('has to call next_step, without a minute of thinking before', async () => {
    await serve({ [GLM]: answer });
    assert.equal(isModelAvailable(), true);
    const reply = await createModel()(messages, NEXT_STEP), [request] = asked;
    assert.deepEqual(reply, { text: written(ROLL_BACK), model: GLM, inputTokens: 1000, outputTokens: 100, units: 9.14 });
    assert.deepEqual(request?.tool_choice, { type: 'function', function: { name: 'next_step' } });
    assert.deepEqual([request.tools.map((tool) => tool.function.name), request.chat_template_kwargs, request.messages], [['next_step'], { enable_thinking: false }, messages]);
  });

  test('is asked in another way if it is the stronger one, which always thinks and cannot be forced', async () => {
    await serve({ [STRONGER_MODEL]: answer });
    assert.equal((await createModel([STRONGER_MODEL])(messages, NEXT_STEP)).model, STRONGER_MODEL);
    const { tool_choice, chat_template_kwargs, reasoning_effort, max_tokens } = asked[0] as Asked & { reasoning_effort: string; max_tokens: number };
    assert.deepEqual([tool_choice, chat_template_kwargs, reasoning_effort, max_tokens], [undefined, undefined, 'low', 1500]);
  });

  test('is also understood if it writes text, or sends an object instead of text', async () => {
    await serve({ text: (_, send) => send(200, completion({ content: 'I would look around.' })), object: (_, send) => send(200, calling({ tool: 'look_around' })), empty: (_, send) => send(200, {}) });
    for (const [model, text] of [['text', 'I would look around.'], ['object', '{"tool":"look_around"}'], ['empty', '']] as const) assert.equal((await createModel([model])(messages, NEXT_STEP)).text, text);
  });

  test('gets help from the second model if it takes long, and both are paid for', async () => {
    await serve({ [GLM]: () => {}, [GEMMA]: answer });
    const reply = await createModel(undefined, 20)(messages, NEXT_STEP);
    assert.equal(reply.model, GEMMA);
    assert.deepEqual(asked.map(({ chat_template_kwargs: options }) => options), [{ enable_thinking: false }, { enable_thinking: false }]);
    assert.equal(Math.round(reply.units * 10) / 10, 17.3);
    assert.match(String(errors.mock.calls[0]?.arguments[0]), /glm-4\.7-flash takes long/);
  });

  test('is replaced by the second model, whatever is wrong with it', async () => {
    const retired = { errors: [{ message: 'This model was retired' }] }, onlyPaid = { errors: [{ code: 5035, message: 'This model needs a paid plan' }] }, half = JSON.stringify(calling(written(ROLL_BACK))).slice(0, 90);
    for (const [status, body] of [[410, retired], [403, onlyPaid], [408, { errors: [{ code: 3007 }] }], [400, {}], [200, '<html>Bad gateway</html>'], [200, half], [200, 'null'], [200, '']] as const) {
      await serve({ [GLM]: (_, send) => send(status, body), [GEMMA]: answer });
      assert.equal((await createModel()(messages, NEXT_STEP)).model, GEMMA, `${status} ${JSON.stringify(body)}`);
      await close();
    }
  });

  test('stays the first one if it was late but still faster than the other', async () => {
    await serve({ [GLM]: (request, send) => setTimeout(() => answer(request, send), 60), [GEMMA]: () => {} });
    const ask = createModel(undefined, 20);
    for (let step = 0; step < 2; step++) assert.equal((await ask(messages, NEXT_STEP)).model, GLM);
    assert.deepEqual(asked.map(({ model }) => model), [GLM, GEMMA, GLM, GEMMA]);
  });

  test('is not asked first in the next steps if it was gone, or too slow for the other', async () => {
    for (const trouble of [(_, send) => send(410, {}), () => {}] as Handler[]) {
      await serve({ [GLM]: trouble, [GEMMA]: answer });
      const ask = createModel(undefined, 20);
      for (let step = 0; step < 3; step++) assert.equal((await ask(messages, NEXT_STEP)).model, GEMMA);
      assert.deepEqual(asked.map(({ model }) => model), [GLM, GEMMA, GEMMA, GEMMA]);
      await close();
    }
  });

  test('gets another chance before all others are given up', async () => {
    let step = 0;
    const until = (last: number): Handler => (request, send) => (step <= last ? send(410, {}) : answer(request, send));
    await serve({ [GLM]: until(1), [GEMMA]: (request, send) => (step === 1 ? answer(request, send) : send(410, {})) });
    const ask = createModel(), models = [];
    for (step = 1; step <= 2; step++) models.push((await ask(messages, NEXT_STEP)).model);
    assert.deepEqual(models, [GEMMA, GLM]);
  });

  test('is asked through a gateway if one is set, which also hears the price', async () => {
    await serve({ [GLM]: answer });
    await createModel()(messages, NEXT_STEP);
    process.env.CLOUDFLARE_GATEWAY = 'my-gateway';
    await createModel()(messages, NEXT_STEP);
    assert.deepEqual(gateways[0], [undefined, undefined]);
    assert.equal(gateways[1]?.[0], 'my-gateway');
    const price = JSON.parse(String(gateways[1]?.[1])) as Record<string, number>;
    assert.deepEqual([price.per_token_in, price.per_token_out].map((dollars) => (dollars! * 1e6).toFixed(4)), ['0.0605', '0.4004']);
  });

  test('gets a second chance if it is busy', async () => {
    let count = 0;
    await serve({ [GLM]: (request, send) => (count++ === 0 ? send(503, {}) : answer(request, send)) });
    mock.timers.enable({ apis: ['setTimeout'] });
    const reply = createModel([GLM])(messages, NEXT_STEP);
    while (count === 0 || asked.length < 2) {
      await new Promise((resolve) => setImmediate(resolve));
      mock.timers.tick(1000);
    }
    assert.equal((await reply).model, GLM);
  });

  for (const code of [2045, 3036, 4006]) {
    test(`says when the free amount is used up, and no other model is asked (code ${code})`, async () => {
      await serve({ [GLM]: (_, send) => send(429, { errors: [{ code, message: 'You have used up your daily free allocation' }] }), [GEMMA]: answer });
      await assert.rejects(createModel()(messages, NEXT_STEP), FreeUsageUsedUp);
      assert.equal(asked.length, 1);
    });
  }
});
