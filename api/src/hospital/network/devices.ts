import type { ServiceName } from '../../contract';
import type { Clock } from '../kernel/clock';
import type { Random } from '../kernel/random';
import { sleep, start, type Task } from '../kernel/task';
import type { Network, Sender } from './network';

/** A machine that sends something all day long and does not wait for answers: a kiosk, a scanner, a monitor */
export interface Device {
  readonly name: string;
  readonly program: ServiceName;
  /** Its button is stuck, and it sends hundreds of requests a second */
  readonly isStuck: boolean;
  getStuck(): void;
}

/** Milliseconds between two requests of a device that is stuck */
const FLOOD = 5;

export function createDevices(clock: Clock, random: Random, network: Network): Device[] {
  /** Tickets, boxes and messages get one number after the other */
  let count = 20_000;

  function connect(name: string, program: ServiceName, pause: number, request: (me: Sender) => Task<unknown>): Device {
    const me = { name, hasCable: true };
    let isStuck = false;
    let stop = start(clock, sendAllDay());

    function* sendAllDay(): Task {
      for (;;) {
        yield* sleep((isStuck ? FLOOD : pause) * random.between(0.7, 1.3));
        count++;
        start(clock, request(me), () => {});
      }
    }

    return {
      name,
      program,
      get isStuck() {
        return isStuck;
      },
      getStuck() {
        stop();
        isStuck = true;
        stop = start(clock, sendAllDay());
      },
    };
  }

  const kiosk = (name: string) => connect(name, 'front-desk', 2200, (me) => network.send(me, 'front-desk', 'showTheWay', count));
  const scanner = (name: string) => connect(name, 'pharmacy', 2000, (me) => network.send(me, 'pharmacy', 'scanBox', count));
  const monitor = (name: string) =>
    connect(name, 'messages', 7000, (me) => {
      const body = `DEV|${name}\nOBX|battery|${40 + (count % 60)}\nEND`;
      return network.send(me, 'messages', 'send', { id: `D-${count}`, body });
    });

  return [
    ...['kiosk-1', 'kiosk-2', 'kiosk-3'].map(kiosk),
    ...['scanner-1', 'scanner-2'].map(scanner),
    ...['monitor-1', 'monitor-2', 'monitor-3', 'monitor-4'].map(monitor),
  ];
}
