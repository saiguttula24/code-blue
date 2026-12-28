import type { Clock } from '../kernel/clock';
import { sleep, type Task } from '../kernel/task';
import type { Blueprint, My } from '../network/blueprint';
import { passwordOf, safety } from '../network/settings';
import { messageOf } from '../network/words';
import { findImpossible, readMessage, type LabResult } from './result-message';

export interface Message {
  id: string;
  from: string;
  body: string;
  arrived: number;
  tries: number;
  /** Why it is still here */
  problem: string;
}

/** Is kept on a disk, so nothing gets lost when the program starts again */
export interface Queue {
  /** The next one is the first */
  waiting: Message[];
  /** Results that no living person can have. They wait here and are not in the records. */
  held: Message[];
  /** What cannot be read waits here for a person */
  aside: Message[];
}

const PAUSE = 1000;

const STORE_RESULT =
  'INSERT OR REPLACE INTO results (visit, patient, glucose, creatinine, hemoglobin, message) VALUES (?, ?, ?, ?, ?, ?)';

/** The queue between the lab, the devices and the records, with a reader that stores what arrives */
export function createMessages(clock: Clock): { blueprint: Blueprint<'messages', null>; queue: Queue } {
  const queue: Queue = { waiting: [], held: [], aside: [] };

  function* readNext(my: My<null>): Task {
    const [message] = queue.waiting;
    if (!message) return yield* sleep(50);
    message.tries++;
    const result = open(message);
    try {
      if (result) yield* store(my, message, result);
    } catch (error) {
      message.problem = messageOf(error);
      my.log.error(`Result ${message.id} not stored: ${message.problem}`);
      return yield* sleep(PAUSE);
    }
    queue.waiting = queue.waiting.filter((one) => one !== message);
  }

  /** Nobody has thought of messages that cannot be read: the reader crashes, starts again, and takes the same one */
  function open(message: Message): LabResult | undefined {
    try {
      return readMessage(message.body);
    } catch (error) {
      message.problem = messageOf(error);
      throw new Error(`message ${message.id} from ${message.from} cannot be read, ${message.problem}`);
    }
  }

  function* store(my: My<null>, message: Message, { visit, patient, measured }: LabResult): Task {
    const impossible = my.setting('value-check') === 'on' ? findImpossible(measured) : undefined;
    queue.held = queue.held.filter(({ id }) => id !== message.id);
    if (impossible) {
      queue.held.push({ ...message, problem: impossible });
      my.log.warning(`Result ${message.id} held back: ${impossible}`);
      return;
    }
    const me = yield* my.signIn(my.name);
    yield* me.query(STORE_RESULT, visit, patient, measured.glucose, measured.creatinine, measured.hemoglobin, message.body);
    my.log.info(`Result ${message.id} stored`);
  }

  const blueprint: Blueprint<'messages', null> = {
    name: 'messages',
    address: '10.0.4.21',
    releases: [
      { version: '1.6', title: 'Messages of the monitors', code: null },
      { version: '1.7', title: 'A number for every message', code: null },
      { version: '1.8', title: 'Shorter names in the log', code: null },
    ],
    version: '1.7',
    settings: {
      'value-check': safety('Results are stored without a look at whether they are possible.'),
      'database-password': passwordOf(5),
    },
    serve(my) {
      my.always('Reader', () => readNext(my));
      return {
        send: {
          failure: ({ id }) => `Message ${id} not accepted`,
          *work({ id, body }, from) {
            yield* my.work(4);
            queue.waiting.push({ id, from, body, arrived: clock.now, tries: 0, problem: '' });
          },
        },
      };
    },
  };
  return { blueprint, queue };
}
