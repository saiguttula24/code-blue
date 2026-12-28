import { sleep } from '../kernel/task';
import type { Target } from '../network/requests';
import { ago, count, duration, messageOf, oneLine } from '../network/words';
import type { Message } from '../programs/messages';
import type { SlowStatement } from '../records/records';
import type { Store } from '../records/store';
import { choose, countCrashes, fit, groupBy, list, LOOK, needAnswerFrom, type Tool } from './tool';

const HALF_A_MINUTE = 30_000;
const SLOW_SEARCH = 500;
const LONG_LOCK = 1000;

export const checkDatabase: Tool = function* ({ records, programs, disk, clock }) {
  yield* sleep(LOOK);
  needAnswerFrom(programs.records);
  const { connections, sessions, slow, store } = records;
  const open = Array.from(sessions.keys(), (session) => ({ ...session, took: clock.now - session.since }));
  const ended = slow.filter(({ since, took }) => since + took > clock.now - HALF_A_MINUTE);
  const searches = groupBy([...ended, ...open].filter(({ table, took }) => !table && took > SLOW_SEARCH), ({ user, sql }) => user + sql);
  const locks = open.filter(({ hasLock, took }) => hasLock && took > LONG_LOCK);
  const files = Array.from(disk.files, ([file, size]) => {
    const writer = disk.writerOf(file);
    return `${file} ${size.toFixed(1)}${writer ? ` (written by ${writer})` : ''}`;
  });
  return fit([
    `Connections: ${connections.busy} of ${connections.size} busy, ${count(connections.waiting, 'request waits', 'requests wait')} for one`,
    ...(searches.length > 0 ? searches.map((group) => describeSearch(group, store)) : ['Slow searches: none']),
    ...(locks.length > 0 ? locks.map((lock) => describeLock(lock, open)) : ['Long locks: none']),
    `Indexes: ${list(listIndexes(store))}`,
    `Disk: ${(disk.size - disk.free()).toFixed(1)} of ${disk.size} GB used: ${list(files)}`,
  ]);
};

function describeSearch(group: SlowStatement[], store: Store): string {
  const { user, sql } = group[0]!;
  const longest = duration(Math.max(...group.map(({ took }) => took)));
  const plan = `${store.plan(sql).join(', ')} (${store.rowsToRead(sql).toLocaleString('en-US')} rows)`;
  return `Slow search: ${group.length}x in 30 s by user ${user}, up to ${longest}: ${oneLine(sql)}. Plan: ${plan}`;
}

function describeLock({ id, user, sql, table, took }: SlowStatement, open: SlowStatement[]): string {
  const waiting = open.filter((other) => other.table === table && !other.hasLock).length;
  return `Lock: session ${id} of ${user}, "${sql}", has locked the table ${table} for ${duration(took)}. Sessions that wait for it: ${waiting}`;
}

/** 'patients_by_name on patients (name)' */
const listIndexes = (store: Store): string[] =>
  store
    .run("SELECT sql FROM sqlite_master WHERE type = 'index' AND sql IS NOT NULL")
    .map(({ sql }) => String(sql).replace(/^CREATE INDEX (\w+) ON /, '$1 on '));

export const checkQueue: Tool = function* ({ queue, programs, clock }) {
  yield* sleep(LOOK);
  needAnswerFrom(programs.messages);
  const { waiting, held, aside } = queue;
  return fit([
    ...describeLine(waiting, clock.now),
    `The reader crashed ${count(countCrashes(programs.messages, clock.now), 'time')} in the last minute.`,
    `Held back by the value check: ${held.length > 0 ? `${count(held.length, 'result')}, for example ${describeSome(held)}` : 'none'}`,
    `Set aside for a person: ${describeSome(aside) || 'none'}`,
  ]);
};

function describeLine(waiting: Message[], now: number): string[] {
  const [first] = waiting;
  if (!first) return ['No messages wait.'];
  const { id, from, tries, problem, body } = first;
  const oldest = Math.min(...waiting.map(({ arrived }) => arrived));
  return [
    `${count(waiting.length, 'message waits', 'messages wait')}, the oldest for ${duration(now - oldest)}`,
    `First in line: ${id} from ${from}, tried ${count(tries, 'time')}${problem && `, ${problem}`}`,
    `Its text: ${body.replaceAll('\n', ' / ')}`,
  ];
}

const describeSome = (messages: Message[]) => messages.slice(-3).map(({ id, problem }) => `${id} (${problem})`).join(', ');

/** One program asks another one who it is, in the same way as in its daily work */
export const testConnection: Tool = function* ({ programs, network, clock }, args) {
  const from = choose('from', args, Object.entries(programs));
  const to = choose<Target>('to', args, [...Object.keys(programs), 'analyzer', 'insurance'].map((name) => [name, name as Target]));
  if (from.process.state !== 'running') throw new Error(`${from.name}: ${from.process.state}, so it cannot ask anybody.`);
  const began = clock.now;
  const certificate = describeCertificate(`${from.name}-${to}`, network.certificates.get(`${from.name}-${to}`)?.until, clock.now);
  try {
    const me = yield* from.signIn(from.name);
    const { name, version, address } = yield* me.ask(to, 'hello', from.name);
    const took = duration(clock.now - began);
    return `${from.name} asked ${to}. "${name}", release ${version}, at ${address} answered after ${took}. The badge was accepted. ${certificate}`;
  } catch (error) {
    return `${from.name} asked ${to}. It did not work, after ${duration(clock.now - began)}: ${messageOf(error)}. ${certificate}`;
  }
};

function describeCertificate(connection: string, until: number | undefined, now: number): string {
  if (until === undefined) return 'This connection needs no certificate.';
  return `The certificate ${connection} ${until > now ? `is valid for ${duration(until - now)} more` : `expired ${ago(now - until)}`}.`;
}
