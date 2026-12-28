import assert from 'node:assert/strict';
import { afterEach, describe, mock, test } from 'node:test';
import { MongoClient } from 'mongodb';
import { createMongoStore, getDatabaseName, remember } from '../src/store/mongo-store';
import { pretendDatabase, type Command } from './helpers/pretend-database';

const open: (() => unknown)[] = [];
const { connect } = MongoClient.prototype;
// The store keeps its connection for good, but a test has to end.
mock.method(MongoClient.prototype, 'connect', function (this: MongoClient) {
  open.push(() => this.close());
  return connect.call(this);
});
afterEach(async () => {
  while (open.length > 0) await open.pop()!();
});

async function openStore(answer: (command: Command) => object | undefined, patience?: number) {
  const { uri, close } = await pretendDatabase(answer);
  open.push(close);
  return createMongoStore(uri, patience);
}

describe('the store in MongoDB', () => {
  test('lets the database count, so that many servers can do it at the same moment', async () => {
    const midnight = new Date('2026-12-29T00:00:00Z'), commands: Command[] = [];
    const store = await openStore((command) => (commands.push(command), 'findAndModify' in command ? { value: { _id: 'runs x', count: 3 } } : {}));
    assert.equal(await store.add('runs x', 1, midnight), 3);
    const [index, change] = commands as [{ indexes: object[] }, { query: object; update: object; upsert: boolean; new: boolean }];
    assert.deepEqual(index.indexes, [{ key: { expiresAt: 1 }, name: 'expiresAt_1', expireAfterSeconds: 0 }]);
    assert.deepEqual([change.query, change.update, change.upsert, change.new], [{ _id: 'runs x' }, { $inc: { count: 1 }, $setOnInsert: { expiresAt: midnight } }, true, true]);
  });

  test('gives up when the database does not answer any more', { timeout: 5000 }, async () => {
    const store = await openStore((command) => ('findAndModify' in command ? undefined : {}), 50);
    await assert.rejects(store.add('runs x', 1), /timed out/);
  });

  test('forgets a connection that failed', async () => {
    let attempts = 0;
    const load = remember(async () => (++attempts === 1 ? Promise.reject(new Error('down')) : 'connected'));
    await assert.rejects(load());
    assert.deepEqual([await load(), await load(), attempts], ['connected', 'connected', 2]);
  });

  test('has a database of its own if the address names none', () => {
    assert.equal(getDatabaseName('mongodb+srv://host/?retryWrites=true'), 'CodeBlue');
    assert.equal(getDatabaseName('mongodb://host/Other'), undefined);
  });
});
