// Knows how the tools of the hospital speak, and finds the lines that are different from a normal day. It does not know what they mean.

const UNUSUAL = [
  // look_around
  /^[a-z-]+: (?:stopped|crashed|starting)/, /, (?:[5-9]|[1-9]\d+)% failed/, /\d{3}\.\d requests\/s/, /memory (?:8[5-9]|9\d|100)%/, /[1-9]\d* crashes/,
  // recent_changes: in the last two minutes
  /^\d[\d.]* m?s ago, /,
  // read_log
  /^(?:error|warning) /,
  // check_service
  /^Clock (\S+), time server (?!\1$)/, /, [1-9]\d* wait\./, /^Senders in the last 10 s: \S+ \d{3}/, /^Blocked senders: (?!none)/,
  // check_database
  /^Slow search: /, /^Lock: /,
  // check_queue
  /^\d{2,} messages wait/, /, tried (?:[2-9]|\d{2,}) times/, /reader crashed [1-9]/, /^Held back by the value check: [1-9]/,
  // test_connection
  /It did not work/, /asked (\S+)\. "(?!\1")/, / expired /,
];

/** What a stranger has typed is no finding and proves nothing, whatever it says. */
export const isTyped = (line: string) => /: Somebody typed at /.test(line);

function isDiskFull(line: string): boolean {
  const [, used, size] = /^Disk: ([\d.]+) of (\d+) GB used/.exec(line) ?? [];
  return Number(used) / Number(size) > 0.97;
}

/** A program that is stopped is worse than one that fails now and then. */
const badness = (line: string) => Number(/(\d+)% failed/.exec(line)?.[1] ?? 100);

/** Where a program runs, and where the others look for it */
function readAddresses(result: string): { program: string; home: string; book: string } | undefined {
  const [, program, home] = /^([a-z-]+): .*, runs at ([\d.]+)/.exec(result) ?? [], [, book] = /^Settings: .*\baddress=([\d.]+)/m.exec(result) ?? [];
  return program && home && book ? { program, home, book } : undefined;
}

/** The worst line comes first. */
export function findUnusual(result: string): string[] {
  const { home = '', book = '' } = readAddresses(result) ?? {};
  const isLost = (line: string) => home !== book && (line.includes(home) || line.includes(book));
  const isUnusual = (line: string) => !isTyped(line) && (isLost(line) || isDiskFull(line) || UNUSUAL.some((pattern) => pattern.test(line)));
  return result.split('\n').filter(isUnusual).sort((a, b) => badness(b) - badness(a));
}

/** What does not fit together in a result, although every part of it looks fine. Whether that is the trouble, the AI decides. */
export function findMisfit(result: string): string | undefined {
  const { program, home, book } = readAddresses(result) ?? {}, [, asked, other] = /^[a-z-]+ asked ([a-z-]+)\. "([a-z-]{1,20})"/.exec(result) ?? [];
  if (home !== book) return `${program} runs at ${home}, but the others look for it at ${book}.`;
  return asked !== other ? `${asked} was asked, but ${other} has answered.` : undefined;
}
