import assert from 'node:assert/strict';
import { before, describe, test } from 'node:test';
import type { SqlJsStatic } from 'sql.js';
import { FIND_PATIENT } from '../../src/hospital/programs/front-desk';
import { EARLIER_RESULTS } from '../../src/hospital/programs/rooms';
import { openStore, type Store } from '../../src/hospital/records/store';
import { namesIn, withoutNames } from '../../src/hospital/records/town';
import { loadSqlite } from './helpers/house';

let sqlite: SqlJsStatic;
before(async () => void (sqlite = await loadSqlite()));

const ask = (store: Store, sql: string) => Object.values(store.run(sql)[0] ?? {})[0];

describe('the town', () => {
  test('has 48,000 people, and nobody twice', () => {
    const store = openStore(sqlite);
    assert.equal(ask(store, 'SELECT count(*) FROM patients'), 48_000);
    assert.equal(ask(store, 'SELECT count(*) FROM (SELECT DISTINCT name, born FROM patients)'), 48_000);
    assert.equal(ask(store, 'SELECT count(*) FROM patients WHERE born IS NOT date(born)'), 0);
    assert.equal(ask(store, 'PRAGMA integrity_check'), 'ok');
  });

  test('is the same in every hospital, and each has its own copy', () => {
    const [one, other] = [openStore(sqlite), openStore(sqlite)];
    one.run('UPDATE patients SET name = ? WHERE id = 1', 'Somebody Else');
    assert.notEqual(ask(other, 'SELECT name FROM patients WHERE id = 1'), 'Somebody Else');
  });

  test('knows its names in every text', () => {
    const store = openStore(sqlite);
    for (const { name } of store.run('SELECT name FROM patients WHERE id % 97 = 0')) {
      assert.deepEqual(namesIn(`Check-in of ${name} failed`), [name]);
      assert.equal(withoutNames(`PID|1|${name}\nEND`), 'PID|1|#\nEND');
    }
    assert.deepEqual(namesIn('Ada Hall-Bakers, Leo and the Garner family, front-desk'), []);
  });
});

describe('the time of a search follows from the plan of SQLite', () => {
  for (const [sql, index, table, size] of [
    [FIND_PATIENT, 'patients_by_name', 'patients', 48_000],
    [EARLIER_RESULTS, 'results_by_patient', 'results', 24_000],
  ] as const) {
    test(`${table} are found with an index, or read one after the other without it`, () => {
      const store = openStore(sqlite);
      assert.match(store.plan(sql).join(), new RegExp(`SEARCH ${table} USING INDEX ${index}`));
      assert.equal(store.rowsToRead(sql), 0);
      store.run(`DROP INDEX ${index}`);
      store.forgetPlans();
      assert.match(store.plan(sql).join(), new RegExp(`SCAN ${table}`));
      assert.equal(store.rowsToRead(sql), size);
    });
  }
});

test('a full disk is a real one: SQLite refuses what does not fit, and loses nothing', () => {
  const store = openStore(sqlite);
  const checkIn = () => store.run('INSERT INTO visits (patient, consent) VALUES (?, ?) RETURNING id', 1, 'I agree. '.repeat(20));
  const [{ id: first }] = checkIn() as [{ id: number }];
  assert.equal(first, 48_001);
  store.setFull(true);
  let stored = 0;
  assert.throws(() => {
    for (; stored < 10; stored++) checkIn();
  }, /database or disk is full/);
  assert.ok(stored <= 2, `${stored} more visits fitted in`);
  assert.throws(checkIn, /database or disk is full/);
  assert.equal(ask(store, 'SELECT max(id) FROM visits'), first + stored);
  store.setFull(false);
  assert.deepEqual(checkIn(), [{ id: first + stored + 1 }]);
  assert.equal(ask(store, 'PRAGMA integrity_check'), 'ok');
});
