import type { Alarm } from '../../../../api/src/contract';
import { chooseReadable } from './readable';

const ring = (...texts: string[]) => texts.map((text) => ({ text }) as Alarm);

describe('the words on the sign of the alarm', () => {
  it('are the first alarms, but not more than somebody can read in this time', () => {
    const [first, second, third] = ['a', 'b', 'c'].map((letter) => letter.repeat(45));
    expect(chooseReadable(ring(first, second, third))).toEqual([first, second]);
  });

  it('are never empty when the first alarm is a long one', () => {
    const long = 'a'.repeat(120);
    expect(chooseReadable(ring(long, 'b'))).toEqual([long]);
  });
});
