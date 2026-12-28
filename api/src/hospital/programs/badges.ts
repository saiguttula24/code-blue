import type { Blueprint, My } from '../network/blueprint';
import type { Badge } from '../network/requests';
import { numberUpTo, passwordOf } from '../network/settings';

/** Longer than this, and a lost badge opens doors for whoever finds it */
const LONGEST_VALIDITY = 300;

function writeBadge(my: My<null>, owner: string): Badge {
  const from = my.time();
  return { owner, from, until: from + parseInt(my.setting('badge-validity')) * 1000 };
}

/** Logs employees and programs in */
export const badges: Blueprint<'badges', null> = {
  name: 'badges',
  address: '10.0.4.17',
  releases: [
    { version: '3.0', title: 'Badges for the new counters', code: null },
    { version: '3.1', title: 'Clearer messages for unknown employees', code: null },
    { version: '3.2', title: 'Less logging', code: null },
  ],
  version: '3.1',
  settings: {
    'badge-validity': {
      ...numberUpTo(86_400, 60, ' s'),
      harm(text) {
        if (parseInt(text) <= LONGEST_VALIDITY) return undefined;
        return `Badges are valid for ${text}, so a lost one opens the records for a long time.`;
      },
    },
    'database-password': passwordOf(7),
  },
  serve: (my) => ({
    signIn: {
      failure: (who) => `${who} cannot sign in`,
      *work(who) {
        yield* my.work(3);
        const [employee] = yield* my.withBadge(writeBadge(my, 'badges')).query('SELECT role FROM employees WHERE name = ?', who);
        if (!employee) throw new Error(`${who} is not on the list of employees`);
        return writeBadge(my, who);
      },
    },
  }),
};
