import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { createClock } from '../../src/hospital/kernel/clock';
import { createPool } from '../../src/hospital/kernel/pool';
import { createProcessor } from '../../src/hospital/kernel/processor';
import { createRandom } from '../../src/hospital/kernel/random';
import { interruptible, sleep, start, within, type Task } from '../../src/hospital/kernel/task';

/** Writes down what happens, with the time */
function watch() {
  const clock = createClock();
  const seen: string[] = [];
  return { clock, seen, note: (text: string) => void seen.push(`${clock.now} ${text}`) };
}

describe('the clock', () => {
  test('does everything in the right order, and first what was planned first', () => {
    const { clock, seen, note } = watch();
    clock.after(200, () => note('late'));
    clock.after(100, () => note('first'));
    clock.after(100, () => note('second'));
    clock.after(50, () => clock.after(50, () => note('third')));
    clock.run(99);
    assert.deepEqual(seen, []);
    clock.run(1);
    assert.deepEqual(seen, ['100 first', '100 second', '100 third']);
    clock.run(500);
    assert.deepEqual(seen.at(-1), '200 late');
    assert.equal(clock.now, 600);
  });

  test('forgets what was called off', () => {
    const { clock, seen, note } = watch();
    const forget = clock.after(10, () => note('never'));
    forget();
    clock.run(100);
    assert.deepEqual(seen, []);
  });
});

describe('a task', () => {
  test('waits, goes on, and gives back its result', () => {
    const { clock, seen, note } = watch();
    function* add(): Task<number> {
      yield* sleep(30);
      note('halfway');
      yield* sleep(30);
      return 42;
    }
    start(clock, add(), (outcome) => note(JSON.stringify(outcome)));
    clock.run(100);
    assert.deepEqual(seen, ['30 halfway', '60 {"value":42}']);
  });

  test('cleans up when it is stopped, and says nothing more', () => {
    const { clock, seen, note } = watch();
    function* work(): Task {
      try {
        yield* sleep(100);
        note('done');
      } finally {
        note('cleaned up');
      }
    }
    const stop = start(clock, work(), () => note('ended'));
    clock.run(40);
    stop();
    clock.run(500);
    assert.deepEqual(seen, ['40 cleaned up']);
  });

  test('gets an error when it takes too long, also in the middle of other tasks', () => {
    const { clock, seen, note } = watch();
    function* slow(): Task<string> {
      try {
        yield* sleep(1000);
        return 'slow';
      } finally {
        note('stopped');
      }
    }
    function* outer(): Task {
      note(yield* within(2000, slow(), () => new Error('too late')));
      try {
        yield* within(300, slow(), () => new Error('too late'));
      } catch (error) {
        note(String(error));
      }
    }
    start(clock, outer());
    clock.run(5000);
    assert.deepEqual(seen, ['1000 stopped', '1000 slow', '1300 stopped', '1300 Error: too late']);
  });

  test('can be interrupted from outside, and the one who waits for it hears why', () => {
    const { clock, seen, note } = watch();
    let interrupt = (_error: Error) => {};
    function* outer(): Task {
      try {
        yield* interruptible(sleep(1000), (stop) => {
          interrupt = stop;
          return () => note('nobody listens any more');
        });
      } catch (error) {
        note(String(error));
      }
    }
    start(clock, outer());
    clock.after(250, () => interrupt(new Error('crashed')));
    clock.run(2000);
    assert.deepEqual(seen, ['250 nobody listens any more', '250 Error: crashed']);
  });

  test('that fails without anybody who listens is a mistake in the code, and is loud', () => {
    const { clock } = watch();
    function* broken(): Task {
      yield* sleep(10);
      throw new Error('a mistake');
    }
    start(clock, broken());
    assert.throws(() => clock.run(20), /a mistake/);
  });
});

describe('a pool', () => {
  function* visit(pool: ReturnType<typeof createPool>, name: string, ms: number, note: (text: string) => void): Task {
    yield* pool.use((function* () {
      note(`${name} in`);
      yield* sleep(ms);
      note(`${name} out`);
    })());
  }

  test('lets in as many as there are places, and the others in the order in which they came', () => {
    const { clock, seen, note } = watch();
    const pool = createPool(() => 2);
    for (const name of ['a', 'b', 'c', 'd']) start(clock, visit(pool, name, name === 'a' ? 100 : 40, note));
    clock.run(10);
    assert.deepEqual([pool.busy, pool.waiting], [2, 2]);
    clock.run(500);
    assert.deepEqual(seen, ['0 a in', '0 b in', '40 b out', '40 c in', '80 c out', '80 d in', '100 a out', '120 d out']);
    assert.deepEqual([pool.busy, pool.waiting], [0, 0]);
  });

  test('loses no place when somebody gives up, neither in the line nor at the moment of being called in', () => {
    const { clock, note } = watch();
    const pool = createPool(() => 1);
    start(clock, visit(pool, 'a', 100, note));
    const giveUp = ['b', 'c'].map((name) => start(clock, visit(pool, name, 100, note)));
    clock.run(50);
    giveUp[0]!();
    assert.equal(pool.waiting, 1);
    // a leaves at 100 and calls c in, who gives up before going on
    clock.after(50, () => giveUp[1]!());
    clock.run(60);
    assert.deepEqual([pool.busy, pool.waiting], [0, 0]);
  });
});

describe('a processor', () => {
  test('divides its time, so two at once take twice as long', () => {
    const { clock, seen, note } = watch();
    const processor = createProcessor(clock);
    function* work(name: string, ms: number): Task {
      yield* processor.work(ms);
      note(name);
    }
    start(clock, work('alone', 100));
    clock.run(200);
    start(clock, work('long', 100));
    start(clock, work('short', 50));
    clock.run(300);
    assert.deepEqual(seen, ['100 alone', '300 short', '350 long']);
  });

  test('gives the time of somebody who gives up to the others', () => {
    const { clock, seen, note } = watch();
    const processor = createProcessor(clock);
    function* work(name: string): Task {
      yield* processor.work(100);
      note(name);
    }
    start(clock, work('a'));
    const giveUp = start(clock, work('b'));
    clock.run(100);
    giveUp();
    clock.run(100);
    assert.deepEqual(seen, ['150 a']);
  });
});

test('chance is the same for the same seed, and evenly spread', () => {
  const [one, same, other] = [createRandom(7), createRandom(7), createRandom(8)];
  const numbers = Array.from({ length: 10_000 }, () => one.next());
  assert.deepEqual(numbers.slice(0, 50), Array.from({ length: 50 }, () => same.next()));
  assert.notEqual(numbers[0], other.next());
  assert.ok(numbers.every((number) => number >= 0 && number < 1));
  const average = numbers.reduce((sum, number) => sum + number) / numbers.length;
  assert.ok(Math.abs(average - 0.5) < 0.02);
});
