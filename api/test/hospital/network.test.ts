import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { createClock } from '../../src/hospital/kernel/clock';
import { createRandom } from '../../src/hospital/kernel/random';
import { sleep, start, type Outcome, type Task } from '../../src/hospital/kernel/task';
import { createNetwork } from '../../src/hospital/network/network';
import { createNumbers } from '../../src/hospital/network/numbers';

const HOUR = 3_600_000;

/** A network with one program, which answers the first, second and third question like this */
function connect(...answers: (() => Task<unknown>)[]) {
  const clock = createClock();
  const network = createNetwork(createRandom(1));
  let calls = 0;
  network.connect({ name: 'records', address: '10.0.4.20', distance: 10, answer: () => answers[calls++]!() });

  const ask = (hasCable = false) => {
    const began = clock.now;
    let took = 0;
    let end: Outcome<unknown> | undefined;
    start(clock, network.ask({ name: 'lab', hasCable }, 'records', 'hello', 'lab'), (outcome) => {
      took = clock.now - began;
      end = outcome;
    });
    clock.run(HOUR);
    return { took, calls, text: end && ('value' in end ? end.value : String(end.error)) };
  };
  return { network, ask };
}

const silent = (): Task<unknown> => sleep(HOUR);
function* friendly(): Task<unknown> {
  return 'hello';
}
function* strict(): Task<unknown> {
  throw new Error('wrong password');
}

describe('a program that asks another one', () => {
  test('waits for three seconds, tries it once more, and then gives up', () => {
    assert.deepEqual(connect(silent, silent).ask(), { took: 6300, calls: 2, text: 'Error: records did not answer within 3 s' });
  });

  test('is content when the second try gets an answer', () => {
    const { calls, text } = connect(silent, friendly).ask();
    assert.deepEqual([calls, text], [2, 'hello']);
  });

  test('does not ask again after a refusal, because the answer would be the same', () => {
    const { calls, text } = connect(strict).ask();
    assert.deepEqual([calls, text], [1, 'Error: wrong password']);
  });

  test('finds it with the address book, and with a cable also without it', () => {
    const { network, ask } = connect(friendly);
    network.addresses.set('records', '10.0.9.99');
    assert.equal(ask().text, 'Error: nobody answers at 10.0.9.99, the address of records');
    assert.equal(ask(true).text, 'hello');
  });
});

test('the numbers of a program are those of its last ten seconds', () => {
  const clock = createClock();
  const { add, summary } = createNumbers(clock);
  assert.deepEqual(summary(), { requests: 0, errors: 0, duration: 0 });
  add({ sender: 'lab', took: 9000, isDone: false });
  clock.run(10_000);
  for (let took = 1; took <= 100; took++) add({ sender: 'lab', took, isDone: took % 4 !== 0 });
  assert.deepEqual(summary(), { requests: 10, errors: 0.25, duration: 95 });
  clock.run(10_000);
  add({ sender: 'lab', took: 7, isDone: true });
  assert.deepEqual(summary(), { requests: 0.1, errors: 0, duration: 7 });
});
