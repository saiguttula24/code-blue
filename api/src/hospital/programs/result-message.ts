import type { Measured } from '../network/requests';

/** What a living person can have, in the units of the records */
const POSSIBLE: Record<keyof Measured, { lowest: number; highest: number; unit: string }> = {
  glucose: { lowest: 1, highest: 45, unit: 'mmol/L' },
  creatinine: { lowest: 15, highest: 1500, unit: 'µmol/L' },
  hemoglobin: { lowest: 3, highest: 25, unit: 'g/dL' },
};

const KINDS = Object.keys(POSSIBLE) as (keyof Measured)[];

export interface LabResult {
  visit: number;
  patient: number;
  measured: Measured;
}

/**
 * Like the messages in real hospitals: a line for each fact, bars between the fields. As in too many of them the unit is missing,
 * so a value in the wrong unit looks like any other, until somebody asks whether a living person can have it.
 */
export function writeResult({ visit, patient, measured }: LabResult, name: string): string {
  const values = KINDS.map((kind) => `OBX|${kind}|${Math.round(measured[kind] * 10) / 10}`);
  return [`PID|${patient}|${name}`, `ORD|${visit}`, ...values, 'END'].join('\n');
}

/** Reads a result. Devices send other messages, for example about their battery, and then there is none. */
export function readMessage(body: string): LabResult | undefined {
  const lines = body.split('\n').map((line) => line.split('|'));
  if (lines.at(-1)?.[0] !== 'END') throw new Error(`it ends in the middle of line ${lines.length}`);
  const empty = lines.findIndex(([kind, , value]) => kind === 'OBX' && !value);
  if (empty >= 0) throw new Error(`line ${empty + 1} has no value`);
  const find = (kind: string, name = '') => lines.find((line) => line[0] === kind && (!name || line[1] === name));
  const visit = find('ORD')?.[1];
  if (!visit) return undefined;
  const valueOf = (kind: keyof Measured) => Number(find('OBX', kind)?.[2]);
  return {
    visit: Number(visit),
    patient: Number(find('PID')?.[1]),
    measured: { glucose: valueOf('glucose'), creatinine: valueOf('creatinine'), hemoglobin: valueOf('hemoglobin') },
  };
}

export function findImpossible(measured: Measured): string | undefined {
  const kind = KINDS.find((one) => !(measured[one] >= POSSIBLE[one].lowest && measured[one] <= POSSIBLE[one].highest));
  if (!kind) return undefined;
  const { lowest, highest, unit } = POSSIBLE[kind];
  return `${kind} ${measured[kind]} is not possible, expected ${lowest} to ${highest} ${unit}`;
}
