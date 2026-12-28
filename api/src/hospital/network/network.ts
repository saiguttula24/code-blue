import type { Random } from '../kernel/random';
import { sleep, within, type Task } from '../kernel/task';
import type { Answer, Badge, Input, Question, Target } from './requests';

/** Milliseconds until somebody who asks gives up, how often they ask, and how long they wait in between */
const PATIENCE = 3000;
const TRIES = 2;
const PAUSE = 300;

/** Nobody has answered. Asking again can help. */
export class Unreachable extends Error {}

export interface Sender {
  name: string;
  badge?: Badge;
  /** Desks, kiosks and devices have a cable to their program. Everybody else looks for it in the address book. */
  hasCable?: boolean;
}

/** Something that has an address and answers requests */
export interface Host {
  readonly name: string;
  readonly address: string;
  /** Milliseconds for one way */
  readonly distance: number;
  answer(question: string, input: unknown, sender: Sender): Task<unknown>;
}

export interface Network {
  /** The address book: under which address a program is found */
  readonly addresses: Map<string, string>;
  /** The certificates of the connections to other companies, such as `lab-analyzer`, with the time when they expire */
  readonly certificates: Map<string, { until: number }>;
  /** Gives a program its line in the address book */
  connect(host: Host): void;
  /** Asks a program, gives up when it takes too long, and tries again when nobody answers */
  ask<T extends Target, Q extends Question<T>>(sender: Sender, to: T, question: Q, input: Input<T, Q>, patience?: number): Task<Answer<T, Q>>;
  /** Asks once and waits as long as it takes */
  send<T extends Target, Q extends Question<T>>(sender: Sender, to: T, question: Q, input: Input<T, Q>): Task<Answer<T, Q>>;
}

export function createNetwork(random: Random): Network {
  const addresses: Network['addresses'] = new Map();
  const hosts: Host[] = [];

  function* send<T extends Target, Q extends Question<T>>(sender: Sender, to: T, question: Q, input: Input<T, Q>): Task<Answer<T, Q>> {
    const address = addresses.get(to);
    const host = hosts.find((one) => (sender.hasCable ? one.name === to : one.address === address));
    if (!host) throw new Unreachable(`nobody answers at ${address}, the address of ${to}`);
    yield* sleep(host.distance * random.between(0.8, 1.4));
    const answer = yield* host.answer(String(question), input, sender);
    yield* sleep(host.distance * random.between(0.8, 1.4));
    return answer as Answer<T, Q>;
  }

  return {
    addresses,
    certificates: new Map(),
    connect(host) {
      hosts.push(host);
      addresses.set(host.name, host.address);
    },
    send,
    *ask(sender, to, question, input, patience = PATIENCE) {
      const tooLate = () => new Unreachable(`${to} did not answer within ${patience / 1000} s`);
      for (let left = TRIES; ; left--) {
        try {
          return yield* within(patience, send(sender, to, question, input), tooLate);
        } catch (error) {
          if (left === 1 || !(error instanceof Unreachable)) throw error;
          yield* sleep(PAUSE);
        }
      }
    },
  };
}
