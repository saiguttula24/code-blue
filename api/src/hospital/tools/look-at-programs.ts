import type { LogLine } from '../../contract';
import { sleep } from '../kernel/task';
import type { Program } from '../network/program';
import { ago, clockTime, count, duration } from '../network/words';
import { withoutNames } from '../records/town';
import { choose, countCrashes, fit, groupBy, list, LOOK, type Tool } from './tool';

const HALF_A_MINUTE = 30_000;
const LEVELS: LogLine['level'][] = ['error', 'warning', 'info'];

/** The programs come first: when there are many alarms, the last ones may be left out, but never a program */
export const lookAround: Tool = function* ({ watch, programs, clock }) {
  yield* sleep(LOOK);
  const lines = Object.values(programs).map((program) => `${program.name}: ${describe(program, clock.now)}`);
  const alarms = watch.alarms.map(({ text, since }) => `Alarm for ${duration(clock.now - since)}: ${text}`);
  return fit([...lines, ...(alarms.length > 0 ? alarms : ['No alarms.'])]);
};

function describe(program: Program, now: number): string {
  const { state, startedAt, memory } = program.process;
  const { requests, errors, duration: took } = program.numbers.summary();
  const crashes = countCrashes(program, now);
  const work = [
    `up ${duration(now - startedAt)}`,
    `${requests.toFixed(1)} requests/s`,
    `${Math.round(errors * 100)}% failed`,
    `95% within ${duration(took)}`,
    `memory ${Math.round((100 * memory.used) / memory.limit)}%`,
  ];
  return [...(state === 'running' ? work : [state]), ...(crashes > 0 ? [`${crashes} crashes in a minute`] : [])].join(', ');
}

export const recentChanges: Tool = function* ({ journal, clock }) {
  yield* sleep(LOOK);
  const changes = journal.changes.map(({ at, who, what }) => `${ago(clock.now - at)}, ${who}: ${what}`);
  return fit(['Changes, the newest one first:', ...changes.reverse()]);
};

/** Counts the lines that differ only in names and numbers. Whoever searches for a word wants to compare them, and gets every line. */
export const readLog: Tool = function* ({ programs, clock }, args) {
  const { name, log } = choose('service', args, Object.entries(programs));
  yield* sleep(LOOK);
  const wanted = (args['contains'] ?? '').trim().toLowerCase();
  const recent = log.lines.filter(({ at }) => at > clock.now - HALF_A_MINUTE);
  const lines = recent.filter(({ level, text }) => `${level}: ${text}`.toLowerCase().includes(wanted));
  const groups = wanted ? lines.reverse().map((line) => [line]) : groupAlike(lines);
  return fit([
    `${name}, last 30 s, ${count(lines.length, 'line')}${wanted && ` with "${wanted}"`}`,
    ...groups.map((group) => {
      const { level, at, text } = group.at(-1)!;
      return `${level} ${group.length > 1 ? `${group.length}x, last one ` : ''}${ago(clock.now - at)}: ${text}`;
    }),
  ]);
};

/** Errors first, and then what comes most often */
function groupAlike(lines: LogLine[]): LogLine[][] {
  const groups = groupBy(lines, ({ level, text }) => `${level} ${withoutNames(text).replace(/\d+/g, '#')}`);
  const rank = ([line]: LogLine[]) => LEVELS.indexOf(line!.level);
  return groups.sort((a, b) => rank(a) - rank(b) || b.length - a.length);
}

export const checkService: Tool = function* ({ programs, clock }, args) {
  const program = choose('service', args, Object.entries(programs));
  yield* sleep(LOOK);
  const { name, versions, address, places, settings, blocked } = program;
  const { state, startedAt, memory } = program.process;
  const age = state === 'running' ? ` for ${duration(clock.now - startedAt)}` : '';
  const before = versions.length > 1 ? ` (before: ${versions.at(-2)})` : '';
  const recent = program.numbers.recent();
  const failed = recent.filter(({ isDone }) => !isDone);
  const senders = groupBy(recent, ({ sender }) => sender).sort((a, b) => b.length - a.length);
  return fit([
    `${name}: ${state}${age}, release ${versions.at(-1)}${before}, runs at ${address}`,
    `Clock ${clockTime(program.time())}, time server ${clockTime(clock.now)}`,
    `Memory ${memory.used} of ${memory.limit} MB, ${countCrashes(program, clock.now)} crashes in the last minute`,
    `Works on ${count(places.busy, 'request')}, ${places.waiting} wait. ${recent.length} in the last 10 s, ${failed.length} failed`,
    `Senders in the last 10 s: ${list(senders.map((group) => `${group[0]!.sender} ${group.length}`))}`,
    `Blocked senders: ${list([...blocked])}`,
    `Settings: ${list(Array.from(settings, ([key, { value }]) => `${key}=${value}`))}`,
  ]);
};
