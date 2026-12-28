import type { Engineer } from '../runs/runs';

const sayDate = (date: string, year?: 'numeric'): string =>
  new Date(date).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year });

/** Whether somebody watches the AI at work or a run of an earlier day. On a small phone there is no room for the detail. */
export function saySource(engineer: Engineer): { short: string; detail: string } {
  return engineer.kind === 'live'
    ? { short: 'Live', detail: ', the AI decides now' }
    : { short: 'Saved run', detail: `, ${sayDate(engineer.recording.date)}` };
}

/** The same after the case, and what comes next. left: how many live runs this visitor still has today */
export function explainSource(engineer: Engineer, left: number, isCutShort = false): string {
  if (engineer.kind === 'live') {
    const what = isCutShort
      ? 'This run was live until the AI stopped answering.'
      : 'This run was live. The AI decided every step while you watched.';
    const next =
      left > 0
        ? `You have ${left} more live ${left === 1 ? 'run' : 'runs'} today.`
        : 'There is no live run left for you today, so from now on you see saved runs.';
    return `${what} ${next}`;
  }
  const why = left > 0 ? '' : ', because the live AI is not available to you right now';
  return `This was a saved run${why}. The AI wrote its words on ${sayDate(engineer.recording.date, 'numeric')}. Your hospital reacted to them just now.`;
}
