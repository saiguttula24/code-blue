import type { Report } from '../../../../api/src/contract';
import type { Entry } from '../case/entries';
import { type Ending, isRepaired } from '../visit/visit';
import { nameModels, people } from '../words';

/** Dollars for 1,000 units, the price of Cloudflare */
const PRICE = 0.011;
/** '0.0007 dollars' */
export const sayPrice = (units: number): string => `${((units * PRICE) / 1000).toFixed(4)} dollars`;

export interface Headline {
  title: string;
  text: string;
}

/** The result in one line */
export function sayEnding(ending: Ending): Headline {
  const { report, because, note } = ending;
  if (because === 'no-engineer') {
    return {
      title: 'Nobody came.',
      text: 'The live AI cannot be reached, and no saved run of this break could be loaded.',
    };
  }
  if (because === 'declined') {
    return {
      title: 'You said no.',
      text: 'This was a saved run, and it only knows what happened after a yes. What the engineer would have tried next, nobody can say.',
    };
  }
  if (because === 'unanswered') {
    return {
      title: 'Nobody answered.',
      text: 'The engineer asked you and got no answer, so it did not do it. This was a saved run, and it only knows what happened after a yes.',
    };
  }
  if (because === 'over') {
    return {
      title: 'Not this time.',
      text: 'The saved run is over, but your hospital still does not work. Something went differently today than in that run.',
    };
  }
  if (isRepaired(ending) && report) {
    return { title: `Repaired in ${report.seconds} seconds.`, text: report.cause };
  }
  if (because === 'no-ai') {
    return {
      title: 'The engineer is gone.',
      text: `${note ?? 'The AI stopped answering in the middle of the work.'} The hospital is still broken.`,
    };
  }
  if (report?.harm.length) {
    return { title: 'Something was lost.', text: report.harm.join(' ') };
  }
  if (report?.outcome === 'called-a-person') {
    return {
      title: 'It gave up.',
      text: `After ${report.seconds} seconds the engineer called a person, because it did not find a way.`,
    };
  }
  return {
    title: 'Not repaired.',
    text: `After ${report?.steps ?? 0} steps and ${report?.seconds ?? 0} seconds the hospital still does not work. That happens, and we do not hide it.`,
  };
}

const times = (count: number): string =>
  count === 1 ? 'once' : count === 2 ? 'twice' : `${count} times`;

/** What the visitor has said to the questions of a case, and how many of them got no answer at all */
export function sayDecisions(entries: Entry[]): string {
  const questions = entries.filter(
    ({ step, approved }) => approved !== undefined || step?.gate === 'declined',
  );
  const count = (answer?: boolean) =>
    questions.filter(({ approved }) => approved === answer).length;
  const [yes, no, silence] = [count(true), count(false), count(undefined)];
  if (questions.length === 0) return 'Nothing was risky enough to ask you.';
  return [
    yes > 0 && `You said yes ${times(yes)}.`,
    no > 0 && `You said no ${times(no)}.`,
    silence > 0 && `${silence === 1 ? 'One question' : `${silence} questions`} got no answer.`,
  ]
    .filter(Boolean)
    .join(' ');
}

export const sayRefused = ({ refused }: Report): string =>
  refused > 0
    ? `The code stopped it ${times(refused)}, because it tried something that is not allowed.`
    : '';

export const sayWaiting = ({ affected }: Report): string =>
  affected > 0
    ? `${people(affected)} had to wait much longer than usual.`
    : 'Nobody had to wait much longer than usual.';

export function sayCost({ steps, units, model }: Report): string {
  const work = `${steps} steps with ${nameModels(model)}`;
  // Not every server says how much it has used.
  if (units === 0) return `${work}.`;
  return `${work}, ${Math.round(units)} units. At ${PRICE} dollars for 1,000 units that is ${sayPrice(units)}.`;
}
