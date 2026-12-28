import type { SqlJsStatic, Statement } from 'sql.js';
import type { Row, Value } from '../network/requests';
import { openTown } from './town';

/** The database itself: a real SQLite. Who may use it, and how long that takes, is the business of the program `records`. */
export interface Store {
  run<R = Row>(sql: string, ...values: Value[]): R[];
  /** What SQLite says about its way to the rows: 'SCAN patients' or 'SEARCH patients USING INDEX patients_by_name (name=?)' */
  plan(sql: string): string[];
  /** How many rows SQLite reads one after the other for this statement. With an index there are none. */
  rowsToRead(sql: string): number;
  /** Must be called when an index has come or gone */
  forgetPlans(): void;
  /** On a full disk the file cannot grow any more. SQLite itself then refuses what does not fit into it. */
  setFull(isFull: boolean): void;
  close(): void;
}

const NO_LIMIT = 1_000_000;

export function openStore(sqlite: SqlJsStatic): Store {
  const database = openTown(sqlite);
  const statements = new Map<string, Statement>();
  const plans = new Map<string, { plan: string[]; rows: number }>();
  let wasFull = false;

  function run<R = Row>(sql: string, ...values: Value[]): R[] {
    const statement = statements.get(sql) ?? database.prepare(sql);
    statements.set(sql, statement);
    const rows: R[] = [];
    try {
      statement.bind(values);
      while (statement.step()) rows.push(statement.getAsObject() as R);
      return rows;
    } finally {
      statement.reset();
    }
  }

  function look(sql: string) {
    // A plan that is asked for with a statement from before would still know the old indexes
    const plan = (database.exec(`EXPLAIN QUERY PLAN ${sql}`)[0]?.values ?? []).map((step) => String(step[3]));
    const scanned = plan.flatMap((step) => /^SCAN (\w+)/.exec(step)?.[1] ?? []);
    const sizes = scanned.flatMap((table) => run<{ size: number }>(`SELECT count(*) AS size FROM ${table}`));
    return { plan, rows: sizes.reduce((sum, { size }) => sum + size, 0) };
  }

  function planOf(sql: string) {
    const known = plans.get(sql) ?? look(sql);
    plans.set(sql, known);
    return known;
  }

  return {
    run,
    plan: (sql) => planOf(sql).plan,
    rowsToRead: (sql) => planOf(sql).rows,
    forgetPlans: () => plans.clear(),
    setFull(isFull) {
      if (isFull === wasFull) return;
      wasFull = isFull;
      const [now] = run<{ page_count: number }>('PRAGMA page_count');
      database.run(`PRAGMA max_page_count = ${isFull ? now?.page_count : NO_LIMIT}`);
    },
    close: () => database.close(),
  };
}
