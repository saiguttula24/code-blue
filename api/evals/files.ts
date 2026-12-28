import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Measuring, Recording } from '../src/contract';
import { cases, type Case } from './cases';
import { TITLES } from './variants';

/** The last run of every case, for every engineer. Not part of the repository. */
const RESULTS = join(__dirname, 'results');
/** What the website plays: one file for every run, and an overview */
const WEBSITE = join(__dirname, '../../web/public/runs'), OVERVIEW = 'measuring.json';

function write(folder: string, file: string, content: object): void {
  mkdirSync(folder, { recursive: true });
  writeFileSync(join(folder, file), `${JSON.stringify(content, null, 1)}\n`);
}

function readSaved<T>(name: string): T | undefined {
  const file = join(WEBSITE, name);
  return existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) as T : undefined;
}

export const isSaved = ({ id }: Case): boolean => existsSync(join(WEBSITE, `${id}.json`));
export const keepResult = (engineer: string, recording: Recording) => write(join(RESULTS, engineer), `${recording.id}.json`, recording);
export const saveForWebsite = (recording: Recording) => write(WEBSITE, `${recording.id}.json`, recording);

/** Built from all saved runs, so it always fits to the files next to it. It names every model that has decided something in one of them. */
export function saveOverview(playScript: (one: Case) => Measuring['script'][number]): void {
  const saved = cases.flatMap(({ id }) => readSaved<Recording>(`${id}.json`) ?? []), models = new Set(saved.flatMap(({ report }) => report.model.split(' and ')).filter(Boolean));
  const date = saved.map((run) => run.date).sort().at(-1) ?? '', results = saved.map(({ id, breaks, report }) => ({ id, breaks, report }));
  const { comparisons } = readSaved<Measuring>(OVERVIEW) ?? {};
  write(WEBSITE, OVERVIEW, { date, model: [...models].join(' and '), results, script: saved.map(playScript), ...(comparisons && { comparisons }) } satisfies Measuring);
}

/** Adds a line to the comparison, or replaces the one with the same name. The runs for the website can be saved before or after that. */
export function saveComparison(line: NonNullable<Measuring['comparisons']>[number], { date, report: { model } }: Recording): void {
  const overview = readSaved<Measuring>(OVERVIEW) ?? { date, model, results: [], script: [] };
  const lines = [...(overview.comparisons ?? []).filter(({ name }) => name !== line.name), line];
  const comparisons = Object.values(TITLES).flatMap((title) => lines.filter(({ name }) => name === title));
  write(WEBSITE, OVERVIEW, { ...overview, comparisons } satisfies Measuring);
}
