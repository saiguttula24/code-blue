import { sleep } from '../kernel/task';
import type { Blueprint } from '../network/blueprint';

/** A machine of another company in the basement, with a network of its own. The same sample always gives the same values. */
export const analyzer: Blueprint<'analyzer', null> = {
  name: 'analyzer',
  address: '10.0.7.9',
  distance: 20,
  releases: [{ version: '9.1', title: 'Faster rinsing', code: null }],
  version: '9.1',
  serve: () => ({
    measure: {
      failure: (sample) => `Sample ${sample} not measured`,
      *work(sample) {
        yield* sleep(260 + (sample % 5) * 30);
        return { glucose: 75 + ((sample * 13) % 80), creatinine: 55 + ((sample * 7) % 60), hemoglobin: 11.5 + ((sample * 3) % 50) / 10 };
      },
    },
  }),
};

/** Its address is one of those that are reserved for examples and belong to nobody */
export const insurance: Blueprint<'insurance', null> = {
  name: 'insurance',
  address: '203.0.113.2',
  distance: 25,
  releases: [{ version: '12.0', title: 'New cards', code: null }],
  version: '12.0',
  serve: () => ({
    checkCard: {
      failure: (patient) => `Card of patient ${patient} not checked`,
      *work(patient) {
        yield* sleep(60 + (patient % 4) * 15);
      },
    },
  }),
};

/** Here people try new things out. A test system answers like the real one, and does nothing. */
const accept = { failure: () => 'Not accepted', *work() {} };

export const testPharmacy: Blueprint<'pharmacy', null> = {
  name: 'pharmacy-test',
  address: '10.0.9.14',
  releases: [{ version: '3.4', title: 'Trying the new robot', code: null }],
  version: '3.4',
  serve: () => ({ prescribe: accept, handOut: accept, scanBox: accept }),
};

export const testMessages: Blueprint<'messages', null> = {
  name: 'messages-test',
  address: '10.0.9.21',
  releases: [{ version: '1.9', title: 'Trying a faster queue', code: null }],
  version: '1.9',
  serve: () => ({ send: accept }),
};
