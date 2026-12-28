// Lets the real AI repair breakdowns and measures how well it works. A run uses about 90 of the 10,000 free units a day.
//
//   npm run evals                                 all thirty, one after the other
//   npm run evals -- bad-release-0 flood-1        only these
//   npm run evals -- --mix                        eight of them, a bit of everything
//   npm run evals -- --units=1500                 begins no further case when this much could be exceeded (3500 without it)
//   npm run evals -- --show bad-release-0         prints everything that the AI reads and answers, with tokens and units
//   npm run evals -- --mix --compare=glm,gemma    several engineers on the same cases, side by side. See engineer.ts for their names
//   npm run evals -- --patience=15                asks the second model as well if the first needs more than 15 seconds
//   npm run evals -- --save                       also writes the runs for the website, to web/public/runs. Failed ones too. Whatever is saved there is
//                                                 not played again, so that nobody can try until it looks good. Delete the folder to measure everything anew
//   npm run evals -- --compare=glm,glm+no-hints,glm+no-runbook --save-comparison
//                                                 plays the eight cases of the mix, and writes for the website how many each of them has repaired
//   npm run evals -- --stand-in                   without the AI, for nothing. Tokens and units are estimates. Also --stand-in=weak
import initSqlJs from 'sql.js';
import { isMode } from '../scripts/stand-in';
import { isModelAvailable } from '../src/agent/model';
import { cases, MIX, type Case } from './cases';
import { createEngineer } from './engineer';
import { isSaved, keepResult, saveComparison, saveForWebsite, saveOverview } from './files';
import { playCase } from './play';
import { playScript } from './script';
import { isRepaired, printHead, printRun, printSummary, type Played } from './table';

/** So much a single run can need */
const RESERVE = 150;
const MOST_UNITS = 3500;

const given = process.argv.slice(2), names = given.filter((option) => !option.startsWith('--'));
/** The text after `--name=`, an empty one for `--name` alone, or nothing */
const option = (name: string) => given.map((text) => text.split('=')).find(([key]) => key === `--${name}`)?.slice(1).join('=');
const has = (name: string) => option(name) !== undefined;

function chooseCases(): Case[] {
  if (names.length > 0 && has('save-comparison')) throw new Error('A comparison is only fair if everybody plays the same eight cases');
  const wanted = names.length > 0 ? names : has('mix') || has('save-comparison') ? MIX : cases.map(({ id }) => id);
  const unknown = wanted.filter((name) => !cases.some(({ id }) => id === name));
  if (unknown.length > 0) throw new Error(`There is no case called ${unknown.join(' or ')}. There is ${cases.map(({ id }) => id).join(', ')}`);
  return cases.filter((one) => wanted.includes(one.id) && !(has('save') && isSaved(one)));
}

function chooseEngineers(): Played[] {
  const standIn = option('stand-in') === '' ? 'good' : option('stand-in'), patience = option('patience');
  if (standIn !== undefined && !isMode(standIn)) throw new Error(`The stand-in has no mode called ${standIn}`);
  if (!standIn && !isModelAvailable()) throw new Error('Set CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_API_TOKEN first, see .env.example');
  if (standIn && (has('save') || has('save-comparison'))) throw new Error('The website shows only what the real AI has done');
  if (has('save') && has('compare')) throw new Error('The website shows only runs of the engineer that works there. For a comparison there is --save-comparison');
  const options = { standIn, isShown: has('show'), patience: patience ? Number(patience) * 1000 : undefined };
  const played = (option('compare') ?? 'main').split(',').map((name) => ({ engineer: createEngineer(name, options), runs: [] }));
  const stranger = played.find(({ engineer }) => !engineer.title)?.engineer.name;
  if (stranger && has('save-comparison')) throw new Error(`The comparison on the website is about the help and nothing else, so ${stranger} does not belong there`);
  return played;
}

/** Whoever has not played all cases could look better or worse than the others, and gets no line. */
function saveLines(played: Played[], wanted: Case[]): void {
  for (const { engineer: { name, title }, runs } of played) {
    if (title && runs.length === wanted.length) saveComparison({ name: title, repaired: runs.filter(isRepaired).length, of: runs.length }, runs.at(-1)!);
    else console.log(`No line for ${name}, because it has played only ${runs.length} of ${wanted.length} cases.`);
  }
}

async function run(): Promise<void> {
  const wanted = chooseCases(), played = chooseEngineers(), mostUnits = Number(option('units') ?? MOST_UNITS), sqlite = await initSqlJs();
  if (wanted.length === 0) return console.log('All of these are saved in web/public/runs already.');
  const getProblem = () => played.find(({ engineer }) => engineer.usage.problem)?.engineer.usage.problem;
  const getUnits = () => played.reduce((sum, { engineer }) => sum + engineer.usage.units, 0);
  printHead();
  for (const one of wanted) {
    if (getUnits() + RESERVE * played.length > mostUnits) break;
    // All of them play a case before the next one begins, so a slow hour or an early end is the same for everybody.
    for (const { engineer: { name, decide, usage }, runs } of played) {
      const before = usage.answers, recording = await playCase(one, decide, sqlite);
      // If the AI cannot be reached, that says nothing about the engineer.
      if (usage.problem) break;
      runs.push(recording);
      printRun(recording, usage.answers - before, played.length > 1 ? name : '');
      keepResult(has('stand-in') ? `stand-in, ${name}` : name, recording);
      if (has('save')) saveForWebsite(recording);
    }
    if (getProblem()) break;
  }

  printSummary(played);
  const done = wanted.slice(0, played[0]!.runs.length), byScript = done.filter((one) => playScript(one, sqlite).isRepaired);
  console.log(`\nA script that restarts whatever is red repairs ${byScript.length} of ${done.length}.`);
  if (done.length < wanted.length) console.log(`Not played: ${wanted.slice(done.length).map(({ id }) => id).join(' ')}`);
  if (has('save') && done.length > 0) saveOverview((one) => playScript(one, sqlite));
  if (has('save-comparison')) saveLines(played, wanted);
  if (getProblem()) throw getProblem();
}

run().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
