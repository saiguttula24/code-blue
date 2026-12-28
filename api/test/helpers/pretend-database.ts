import { BSON, ObjectId } from 'mongodb';
import { createServer, type AddressInfo, type Socket } from 'node:net';

export type Command = Record<string, unknown>;

/** Length, number, number of the question, kind, flags and one more byte. The document stands behind them. */
const HEAD = 21;
const MESSAGE = 2013;

function wrap(document: object, question: number): Buffer {
  const body = BSON.serialize(document), head = Buffer.alloc(HEAD);
  for (const [index, number] of [HEAD + body.length, 0, question, MESSAGE].entries()) head.writeInt32LE(number, index * 4);
  return Buffer.concat([head, body]);
}

/** Speaks as much of MongoDB's language as a store needs. Without an answer to a command, whoever has sent it waits. */
export async function pretendDatabase(answer: (command: Command) => object | undefined): Promise<{ uri: string; close: () => void }> {
  const sockets = new Set<Socket>();
  const server = createServer((socket) => {
    sockets.add(socket);
    let received = Buffer.alloc(0);
    socket.on('data', (data) => {
      received = Buffer.concat([received, data]);
      while (received.length >= HEAD && received.length >= received.readInt32LE(0)) {
        const message = received.subarray(0, received.readInt32LE(0)), command = BSON.deserialize(message.subarray(HEAD)) as Command;
        received = received.subarray(message.length);
        const reply = 'hello' in command ? { serviceId: new ObjectId(), minWireVersion: 0, maxWireVersion: 25, logicalSessionTimeoutMinutes: 30 } : answer(command);
        if (reply) socket.write(wrap({ ok: 1, ...reply }, message.readInt32LE(4)));
      }
    });
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  return {
    // Behind a load balancer, the driver greets in the same language in which it asks.
    uri: `mongodb://127.0.0.1:${(server.address() as AddressInfo).port}/?loadBalanced=true`,
    close() {
      server.close();
      for (const socket of sockets) socket.destroy();
    },
  };
}
