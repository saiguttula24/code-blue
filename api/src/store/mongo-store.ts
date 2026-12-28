import { MongoClient, type Collection } from 'mongodb';
import type { Store } from './store';

interface Counter {
  _id: string;
  count: number;
  expiresAt?: Date;
}

/** Loads something once and keeps it. A failed attempt is forgotten, so the next request tries again. */
export function remember<T>(load: () => Promise<T>): () => Promise<T> {
  let result: Promise<T> | undefined;
  return () => (result ??= load().catch((error: unknown) => {
    result = undefined;
    throw error;
  }));
}

/** Hosts often give an address without a database name, and MongoDB would then call the database "test". */
export const getDatabaseName = (uri: string) => (/^mongodb(?:\+srv)?:\/\/[^/]+\/[^?]/.test(uri) ? undefined : 'CodeBlue');

/** Milliseconds. Without a limit, a database that does not answer any more would keep every visitor waiting. */
const PATIENCE = 5000;

export function createMongoStore(uri: string, patience = PATIENCE): Store {
  // All requests share one connection. Once connected, the driver recovers from a lost one by itself.
  const connect = remember(async () => {
    const client = new MongoClient(uri, { maxPoolSize: 5, serverSelectionTimeoutMS: patience, socketTimeoutMS: patience, waitQueueTimeoutMS: patience });
    try {
      await client.connect();
      const counters: Collection<Counter> = client.db(getDatabaseName(uri)).collection('Counters');
      // MongoDB removes by itself what has expired, and keeps what has no such date
      await counters.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 });
      return counters;
    } catch (error) {
      await client.close().catch(() => {});
      throw error;
    }
  });

  return {
    async add(counter, amount, expiresAt) {
      const counters = await connect();
      const change = { $inc: { count: amount }, ...(expiresAt && { $setOnInsert: { expiresAt } }) };
      const result = await counters.findOneAndUpdate({ _id: counter }, change, { upsert: true, returnDocument: 'after' });
      return result?.count ?? amount;
    },
    async read(counter) {
      const counters = await connect();
      return (await counters.findOne({ _id: counter }))?.count ?? 0;
    },
  };
}
