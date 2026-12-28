import type { Alarm } from '../../../../api/src/contract';

/** Characters. So much can be read before the engineer arrives. */
const READABLE = 100;

/** The alarm that rang first, and the next ones as long as somebody can still read them all. */
export function chooseReadable(alarms: Alarm[]): string[] {
  let length = 0;
  return alarms
    .map(({ text }) => text)
    .filter((text, index) => (length += text.length) <= READABLE || index === 0);
}
