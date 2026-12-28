import type { SqlJsStatic } from 'sql.js';
import type { Clock } from '../kernel/clock';
import { createPool, type Pool } from '../kernel/pool';
import { interruptible, sleep, type Task } from '../kernel/task';
import type { Blueprint, My } from '../network/blueprint';
import type { Disk } from '../network/disk';
import type { Row, Statement } from '../network/requests';
import { numberUpTo, oneOf, safety } from '../network/settings';
import { duration, oneLine } from '../network/words';
import { openStore, type Store } from './store';

/** Somebody who is connected to the database at this moment */
export interface Session {
  id: string;
  user: string;
  sql: string;
  since: number;
  /** The table that it changes. Only one session at a time can hold the lock on a table. */
  table: string | undefined;
  hasLock: boolean;
}

export interface SlowStatement extends Session {
  took: number;
}

/** Reads a table for hours, and nobody can change it meanwhile. After a restart of the database it begins again. */
export interface Report {
  session: string;
  title: string;
  table: string;
}

export interface Records {
  blueprint: Blueprint<'records', null>;
  store: Store;
  /** The valid password of every user, such as 'version 3'. Every program has its own copy in a setting. */
  passwords: Map<string, string>;
  /** Everybody who is connected, and how to break them off. Whoever waits for the answer gets an error then. */
  sessions: ReadonlyMap<Session, () => void>;
  /** Statements that took long, the newest one last */
  slow: readonly SlowStatement[];
  /** Run one after the other. A report is over when somebody stops its session. */
  reports: Report[];
  readonly connections: Pool;
}

/**
 * Milliseconds for every statement, and how many rows can be read in every millisecond more. A real database reads about a hundred
 * times as many, and a large hospital has about a hundred times as many rows. So a missing index hurts here as much as it does there.
 */
const LEAST = 4;
const ROWS = 20;
/** Megabytes of an answer that is kept for the next one who asks */
const ANSWER = 6;
const SLOW = 800;
const REMEMBERED = 50;
/** Gigabytes. Numbers with fractions never add up to exactly zero. */
const NOTHING = 0.01;

export function createRecords(sqlite: SqlJsStatic, clock: Clock, disk: Disk): Records {
  const store = openStore(sqlite);
  const sessions = new Map<Session, () => void>();
  const slow: SlowStatement[] = [];
  const reports: Report[] = [];
  const passwords = new Map<string, string>();
  let connections = createPool(() => 1);
  let locks = new Map<string, Pool>();
  let lastSession = 1200;

  /** The session is there as long as the work takes */
  function open<T>(session: Session, work: Task<T>): Task<T> {
    const { id, table } = session;
    return interruptible(table ? lockOf(table).use(work) : work, (interrupt) => {
      sessions.set(session, () => interrupt(new Error(`session ${id} was stopped`)));
      return () => sessions.delete(session);
    });
  }

  function lockOf(table: string): Pool {
    const lock = locks.get(table) ?? createPool(() => 1);
    locks.set(table, lock);
    return lock;
  }

  function* execute(my: My<null>, { sql, values, user }: Statement): Task<Row[]> {
    const session: Session = { id: `S-${++lastSession}`, user, sql, since: clock.now, table: changedBy(sql), hasLock: false };
    try {
      return yield* open(session, work(my, session, values));
    } finally {
      const took = clock.now - session.since;
      if (took > SLOW) noteSlow(my, { ...session, took });
    }
  }

  function* work(my: My<null>, session: Session, values: Statement['values']): Task<Row[]> {
    session.hasLock = session.table !== undefined;
    yield* my.work(LEAST + store.rowsToRead(session.sql) / ROWS);
    my.remember('keep-answers', ANSWER);
    store.setFull(disk.free() < NOTHING);
    return store.run(session.sql, ...values);
  }

  function noteSlow(my: My<null>, statement: SlowStatement): void {
    slow.push(statement);
    if (slow.length > REMEMBERED) slow.shift();
    const { took, user, sql, table, hasLock } = statement;
    const reason = table && !hasLock ? `, waiting for the lock on ${table}` : '';
    my.log.warning(`${duration(took)} for user ${user}${reason}: ${oneLine(sql)}`);
  }

  function* runReport(report: Report): Task {
    const { session: id, title, table } = report;
    const session = { id, user: 'reports', sql: title, since: clock.now, table, hasLock: false };
    try {
      yield* open(session, readForHours(session));
    } catch {
      reports.splice(reports.indexOf(report), 1);
    }
  }

  function* readForHours(session: Session): Task {
    session.hasLock = true;
    for (;;) yield* sleep(3_600_000);
  }

  const blueprint: Blueprint<'records', null> = {
    name: 'records',
    address: '10.0.4.20',
    releases: [
      { version: '9.3', title: 'Smaller backups', code: null },
      { version: '9.4', title: 'Reports in the background', code: null },
      { version: '9.5', title: 'Clearer messages', code: null },
    ],
    version: '9.4',
    memory: 420,
    settings: {
      'requests-at-once': numberUpTo(500, 60),
      connections: numberUpTo(200, 4),
      login: safety('Everybody can read and change the records without a password.'),
      'keep-answers': oneOf('50', '25', 'all'),
    },
    serve(my) {
      connections = createPool(() => Number(my.setting('connections')));
      locks = new Map();
      my.always('Report', function* () {
        const [report] = reports;
        yield* report ? runReport(report) : sleep(200);
      });
      return {
        query: {
          failure: ({ sql }) => `${shortly(sql)} failed`,
          *work(statement) {
            const { user, password } = statement;
            if (my.setting('login') === 'on' && password !== passwords.get(user)) throw new Error(`wrong password for user ${user}`);
            return yield* connections.use(execute(my, statement));
          },
        },
      };
    },
  };

  return {
    blueprint,
    store,
    passwords,
    sessions,
    slow,
    reports,
    get connections() {
      return connections;
    },
  };
}

const changedBy = (sql: string) => /^(?:INSERT (?:OR \w+ )?INTO|UPDATE) (\w+)/.exec(sql)?.[1];

/** 'INSERT INTO visits', 'SELECT FROM patients' */
function shortly(sql: string): string {
  const plain = oneLine(sql).replace(/^SELECT .*? FROM/, 'SELECT FROM').replace(/^INSERT OR \w+/, 'INSERT');
  return plain.split(' ').slice(0, 3).join(' ');
}
