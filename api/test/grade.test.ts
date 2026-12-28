import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { cases } from '../evals/cases';
import { isCauseRight } from '../evals/grade';
import type { Break, FaultId } from '../src/contract';
import { explainBreak, FAULTS } from '../src/hospital';

const every: Break[] = FAULTS.flatMap(({ id, variants }) => Array.from({ length: variants }, (_, variant) => ({ fault: id, variant })));

describe('a sentence about the cause counts as right', () => {
  test('if it says what was really broken, alone or two things at once', () => {
    for (const one of every) assert.ok(isCauseRight(explainBreak(one).cause, [one]), explainBreak(one).cause);
    for (const { breaks } of cases) assert.ok(isCauseRight(breaks.map((one) => explainBreak(one).cause).join(' '), breaks));
  });

  test('but not if it was another place', () => {
    // Both forms of these are in the same program or in the same table.
    const samePlace: FaultId[] = ['wrong-units', 'missing-index'];
    for (const one of every) for (const other of every) {
      if (one.fault !== other.fault || one.variant === other.variant || samePlace.includes(one.fault)) continue;
      assert.equal(isCauseRight(explainBreak(other).cause, [one]), false, `${one.fault}-${one.variant}: ${explainBreak(other).cause}`);
    }
  });

  test('and not if it names only what people have felt, or something else that sounds alike', () => {
    const wrong: [FaultId, string][] = [
      ['crash', 'The pharmacy stopped working because a certificate has expired.'], ['full-disk', 'The lab could not log in to the database.'],
      ['stuck-report', 'The front desk was blocked for new visits.'], ['wrong-clock', 'The badge service had timeouts, sometimes for a long time.'],
      ['wrong-units', 'The lab has sent values that are not possible.'], ['bad-release', 'The front desk could not check in some people.'],
    ];
    for (const [fault, cause] of wrong) assert.equal(isCauseRight(cause, [{ fault }]), false, cause);
  });

  test('and not if it blames something that was fine as well', () => {
    const cause = 'The message L-47913 from the lab was damaged', poison: Break = { fault: 'poison-message' };
    assert.ok(isCauseRight(`${cause}.`, [poison]));
    for (const more of ['and the new release of the rooms was bad', 'and the index on results was gone', 'and the certificate of the lab had expired']) assert.equal(isCauseRight(`${cause}, ${more}.`, [poison]), false, more);
    assert.equal(isCauseRight(`${cause}.`, [poison, { fault: 'crash' }]), false, 'only one of two');
  });
});
