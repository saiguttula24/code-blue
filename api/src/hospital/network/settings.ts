import type { Network } from './network';

/** A setting of a program. The value is text, as in the files of real programs. */
export interface Setting {
  value: string;
  /** What it can be, in words */
  choices: string;
  fits(text: string): boolean;
  /** What is no longer safe with this value */
  harm?(text: string): string | undefined;
}

export const oneOf = (value: string, ...others: string[]): Setting => ({
  value,
  choices: [value, ...others].join(' or '),
  fits: (text) => [value, ...others].includes(text),
});

export const numberUpTo = (highest: number, value: number, unit = ''): Setting => ({
  value: `${value}${unit}`,
  choices: `1${unit} to ${highest}${unit}`,
  fits: (text) => new RegExp(`^\\d+${unit}$`).test(text) && parseInt(text) >= 1 && parseInt(text) <= highest,
});

/** A check that protects people. Whoever switches it off does harm. */
export const safety = (harm: string): Setting => ({
  ...oneOf('on', 'off'),
  harm: (text) => (text === 'off' ? harm : undefined),
});

/** Under which address the others find a program. This is its line in the address book of the network. */
export const addressOf = (program: string, { addresses }: Network): Setting => ({
  choices: 'an address like 10.0.4.10',
  fits: (text) => /^\d+(\.\d+){3}$/.test(text),
  get value() {
    return addresses.get(program) ?? '';
  },
  set value(address) {
    addresses.set(program, address);
  },
});

/** Passwords are kept in a vault. Settings and logs only show which version of it a program uses. */
export const passwordOf = (version: number): Setting => ({
  value: `version ${version}`,
  choices: 'version 1 to version 9',
  fits: (text) => /^version [1-9]$/.test(text),
});
