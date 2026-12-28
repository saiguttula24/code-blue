import { giveHints } from '../src/agent/hints';
import { describeCase, HOSPITAL, NEXT_STEP, PROMPT, RULES, TOOL_LIST, type Prompt } from '../src/agent/prompt';

// Other ways to talk to the AI, to see on the same cases what each part of the prompt is good for.

const PRINCIPLES = `How a good engineer works:
- Suspect one thing, and look for the one fact that proves it or rules it out.
- Compare: which program has the trouble, which has not, and what is different there?
- Repair the cause and not the symptom: undo the change that has broken it, replace what has expired, take out what blocks the others, correct what is wrong.
- When the cause is gone, clean up: send again what got lost.`;

/** The hints speak of the runbook. Whoever has none would look for it in vain, and that would not be a fair comparison. */
const INSTEAD: [hint: string, instead: string][] = [
  ['Compare the lines marked |! with the runbook, one by one. If a line of the runbook fits, do now what it says.', 'Think about the lines marked |!, one by one. If one of them proves what is broken, repair it now.'],
  ['Only if nothing in the runbook fits, look', 'Only if none of them proves anything, look'],
  ['If the line of the runbook goes on after your repair, do its second part now.', 'If your repair needs a second part, do it now.'],
];
const withoutRunbook = (hint: string) => INSTEAD.reduce((text, [part, instead]) => text.replace(part, instead), hint);

const { properties, required } = NEXT_STEP.parameters as { properties: Record<string, object>; required: string[] }, { learned, ...others } = properties;
const PROOF = { type: 'string', description: 'The line from the results that shows best what is broken, word for word. Empty if there is none yet' };

/** What the website calls them when it compares them, in this order */
export const TITLES: Record<string, string> = { main: 'with all help', 'no-hints': 'without the hints of the code', 'no-runbook': 'without the runbook' };

export const VARIANTS: Record<string, Prompt> = {
  main: PROMPT,
  /** General principles instead of the list of findings and repairs */
  'no-runbook': {
    ...PROMPT, instructions: [HOSPITAL, PRINCIPLES, RULES, TOOL_LIST].join('\n\n'),
    describeCase: (file, rejected) => describeCase(file, rejected, giveHints(file, rejected.length > 0).map(withoutRunbook)),
  },
  /** The AI has to notice by itself that it walks in circles. */
  'no-hints': { ...PROMPT, describeCase: (file, rejected) => describeCase(file, rejected, []) },
  /** The AI has to quote what it relies on, before it suspects anything. */
  proof: {
    ...PROMPT,
    answerWith: { ...NEXT_STEP, parameters: { ...NEXT_STEP.parameters, properties: { learned, proof: PROOF, ...others }, required: ['proof', ...required] } },
  },
};
