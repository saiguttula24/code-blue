import { createHmac, randomUUID, timingSafeEqual } from 'node:crypto';

/** Allows one run. It is signed, so nobody can write one or change it. */
export interface Pass {
  run: string;
  /** Whom the run was counted for, scrambled */
  visitor: string;
  /** Milliseconds */
  until: number;
}

/** A person may need a while for an answer. */
const VALID = 20 * 60 * 1000;

export interface Passes {
  issue(visitor: string): string;
  /** Nothing if it was not issued here or is too old */
  read(sent: unknown): Pass | undefined;
}

/**
 * A pass is not tied to an address, because phones and large offices change theirs in the middle of a run.
 * Whoever steals one gets no more than what is left of its few steps.
 */
export function createPasses(secret: string, now: () => Date): Passes {
  const sign = (text: string) => createHmac('sha256', secret).update(`pass ${text}`).digest('base64url');

  const isSigned = (text: string, signature: string) => {
    const expected = Buffer.from(sign(text)), given = Buffer.from(signature);
    return expected.length === given.length && timingSafeEqual(expected, given);
  };

  return {
    issue(visitor) {
      const pass: Pass = { run: randomUUID(), visitor, until: now().getTime() + VALID };
      const text = Buffer.from(JSON.stringify(pass)).toString('base64url');
      return `${text}.${sign(text)}`;
    },
    read(sent) {
      const [, text = '', signature = ''] = /^([\w-]+)\.([\w-]+)$/.exec(typeof sent === 'string' ? sent : '') ?? [];
      if (!isSigned(text, signature)) return undefined;
      // Whatever has our signature was written above.
      const pass = JSON.parse(Buffer.from(text, 'base64url').toString()) as Pass;
      return pass.until > now().getTime() ? pass : undefined;
    },
  };
}
