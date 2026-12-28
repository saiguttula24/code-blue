import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { createApp, type Services } from '../../src/app';
import { createMemoryStore } from '../../src/store/memory-store';

export const listen = (server: { listen: (port: number, done: () => void) => Server }) => new Promise<{ url: string; close: () => Promise<void> }>((resolve) => {
  const started = server.listen(0, () => resolve({
    url: `http://127.0.0.1:${(started.address() as AddressInfo).port}`,
    close: () => new Promise((closed) => {
      started.close(() => closed());
      started.closeAllConnections();
    }),
  }));
});

/** The API with an AI that only pretends, on a free port */
export const startApi = (services: Pick<Services, 'askModel'> & Partial<Services>) => listen(createApp({
  store: createMemoryStore(services.now), isModelAvailable: () => true, secret: 'secret of the tests', now: () => new Date(), ...services,
}));
