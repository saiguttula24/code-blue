import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import type { RunEvent } from '../src/contract';
import { MOST_STEPS, ROUTINE } from '../src/agent/tools';
import { call, decision, FINISH, play, ROLL_BACK } from './helpers/engineers';
import { openTinyHospital } from './helpers/tiny-hospital';

const READ_LOG = call('read_log', { service: 'front-desk' }), CHECK_QUEUE = call('check_queue'), RESTART = call('restart', { service: 'front-desk' }), GIVE_UP = call('call_a_person', { reason: 'I cannot find the cause.' });
const CONTENT = /The check from outside finds nothing wrong any more\.$/, NOT_CONTENT = /The check from outside still finds:\n- Check-in: \d of 10 people cannot be checked in\.$/;

describe('an engineer who knows what to do', () => {
  test('finds the cause, asks before the risky step, and gets the hospital running again', async () => {
    const { report, steps, questions, calls } = await play([READ_LOG, ROLL_BACK, FINISH]);
    assert.deepEqual(calls.map(({ tool }) => tool), ['look_around', 'recent_changes', 'read_log', 'roll_back']);
    assert.deepEqual(steps.map(({ gate }) => gate), ['free', 'free', 'free', 'approved', 'free']);
    assert.equal(questions.length, 1);
    assert.deepEqual(report, {
      outcome: 'repaired', cause: FINISH.args.cause, prevention: FINISH.args.prevention, repairs: ['Went back to the previous release of the front desk'],
      seconds: 10, steps: 5, approved: 1, declined: 0, refused: 0, affected: 12, harm: [], model: 'pretend', units: 30,
    });
  });

  test('is asked only after the code has done the routine of every engineer', async () => {
    const { files, steps } = await play([ROLL_BACK, FINISH]);
    assert.deepEqual(files[0]!.alarms, ['Check-in: 7 of 10 people cannot be checked in.']);
    assert.deepEqual(files[0]!.steps.map(({ call: { tool }, by, suspect, sure }) => [tool, by, suspect, sure]), [['look_around', 'routine', '', 0], ['recent_changes', 'routine', '', 0]]);
    assert.deepEqual(steps.map(({ by }) => by), ['routine', 'routine', undefined, undefined]);
  });

  test('is followed by the page, event by event', async () => {
    const { events } = await play([ROLL_BACK, FINISH]);
    assert.deepEqual(events.map(({ type }) => type), ['decided', 'step', 'decided', 'step', 'thinking', 'decided', 'question', 'answered', 'step', 'thinking', 'decided', 'step', 'end']);
    const numbers = events.flatMap((event) => ('number' in event ? [event.number] : event.type === 'step' ? [event.step.number] : []));
    assert.deepEqual(numbers, [1, 1, 2, 2, 3, 3, 3, 3, 3, 4, 4, 4]);
  });

  test('gets to read every result, but no names', async () => {
    const { files } = await play([READ_LOG, ROLL_BACK, FINISH]);
    assert.match(files[1]!.steps[2]!.result, /no middle name for \[name 1\]/);
    assert.doesNotMatch(JSON.stringify(files), /Elena|Marsh/);
  });

  test('can have had a second opinion, which is written down', async () => {
    const models = [['small'], ['large', 'second-opinion'], ['small']] as const, script = [READ_LOG, ROLL_BACK, FINISH];
    const { steps, report } = await play([], { decide: async ({ steps: { length } }) => {
      const [model, by] = models[length - 2]!;
      return { decision: decision(script[length - 2]!), model, units: 10, thinking: 1000, ...(by && { by }) };
    } });
    assert.deepEqual(steps.map(({ by }) => by), ['routine', 'routine', undefined, 'second-opinion', undefined]);
    assert.equal(report.model, 'small and large');
  });
});

test('answers of the AI that could not be carried out are kept with the step, so that everybody can see them', async () => {
  const rejected = [{ call: 'read_log {"service":"kitchen"}', reason: 'There is no program called "kitchen".' }], script = [READ_LOG, ROLL_BACK, FINISH];
  const { steps } = await play([], { decide: async ({ steps: { length } }) => ({ decision: decision(script[length - 2]!), model: 'pretend', units: 10, thinking: 1000, ...(length === 2 && { rejected }) }) });
  assert.deepEqual(steps.map((step) => step.rejected), [undefined, undefined, rejected, undefined, undefined]);
  assert.equal('rejected' in steps[3]!, false);
});

describe('whether a repair has helped', () => {
  test('the engineer reads right after it', async () => {
    const { files, steps } = await play([RESTART, ROLL_BACK, FINISH]);
    assert.match(files[1]!.steps[2]!.result, NOT_CONTENT);
    assert.match(files[2]!.steps[3]!.result, CONTENT);
    assert.ok(steps[3]!.at - steps[2]!.at >= 5000, 'the last people had to be checked in first');
  });

  test('decides about an attempt: one that has not helped is taken back in the same step, and nobody finds it in the report', async () => {
    const attempt = call('change_setting', { service: 'lab', setting: 'requests-at-once', value: '4' });
    const { calls, steps, report } = await play([attempt, ROLL_BACK, FINISH]);
    assert.deepEqual(calls.slice(2), [attempt, { ...attempt, args: { ...attempt.args, value: '8' } }, ROLL_BACK]);
    assert.match(steps[2]!.result, /^requests-at-once of lab is 4 now, before it was 8\.\nIt did not help, so requests-at-once was set back to 8\.\nThe check from outside still finds:/);
    assert.deepEqual(report.repairs, ['Went back to the previous release of the front desk']);
  });

  test('is clear soon if nothing gets better', async () => {
    const { steps } = await play([RESTART, GIVE_UP]);
    assert.ok(steps[2]!.at - steps[1]!.at <= 6000);
  });

  test('is corrected after one of the next looks if it takes longer than usual', async () => {
    const { files, report } = await play([ROLL_BACK, CHECK_QUEUE, CHECK_QUEUE, FINISH], openTinyHospital({ isSudden: true }).options);
    assert.match(files[1]!.steps[2]!.result, NOT_CONTENT);
    assert.equal(files[2]!.steps[3]!.result, 'check_queue done');
    assert.match(files[3]!.steps[4]!.result, CONTENT);
    assert.equal(report.outcome, 'repaired');
  });

  test('is not for the engineer to say: a claim to be done counts only if the check agrees', async () => {
    const { report, files, steps } = await play([FINISH, ROLL_BACK, FINISH]);
    assert.deepEqual(steps.slice(2).map(({ ok }) => ok), [false, true, true]);
    assert.match(files[1]!.steps[2]!.result, NOT_CONTENT);
    assert.equal(report.outcome, 'repaired');
  });

  test('does not matter if there is harm: that is never a repair', async () => {
    const harm = ['Four lab results are lost.'], { options } = openTinyHospital();
    const { report, files } = await play([ROLL_BACK, FINISH, GIVE_UP], { ...options, hospital: { ...options.hospital, check: async () => ({ isHealthy: true, problems: [], harm }) } });
    assert.match(files[1]!.steps[2]!.result, /still finds:\n- Harm that you cannot repair, so call a person: Four lab results are lost\./);
    assert.equal(files[2]!.steps[3]!.ok, false);
    assert.deepEqual([report.outcome, report.harm], ['called-a-person', harm]);
  });
});

describe('a run ends', () => {
  test('when the engineer calls a person', async () => {
    const { report, steps } = await play([READ_LOG, GIVE_UP]);
    assert.deepEqual([report.outcome, report.cause, steps.length], ['called-a-person', '', 4]);
  });

  test('after all steps are used up, also with an engineer who does the same again and again', async () => {
    const { report, steps, calls } = await play(Array(MOST_STEPS - ROUTINE.length).fill(CHECK_QUEUE));
    assert.deepEqual([report.outcome, steps.length], ['no-answer', MOST_STEPS]);
    assert.equal(calls.filter(({ tool }) => tool === 'check_queue').length, 5, 'the gate does not let the same call through forever');
    assert.match(steps.at(-1)!.result, /^Not allowed: Exactly this call was already made 5 times/);
  });

  test('with a repair, if the very last step has helped', async () => {
    const { report } = await play([...Array(MOST_STEPS - ROUTINE.length - 1).fill(CHECK_QUEUE), ROLL_BACK]);
    assert.equal(report.outcome, 'repaired');
    assert.equal(report.cause, 'The engineer went back to the previous release of the front desk, and after that everything worked again.');
  });

  test('when the AI cannot be reached twice in a row, but not after one failure', async () => {
    const down = new Error('No connection');
    assert.equal((await play([READ_LOG, down, ROLL_BACK, FINISH])).report.outcome, 'repaired');
    const { report, events } = await play([READ_LOG, down, down]);
    assert.deepEqual([report.outcome, report.steps, report.units], ['no-answer', 3, 10]);
    assert.equal(events.at(-1)?.type, 'end');
  });

  test('at once when it is broken off, also in the middle of a question', async () => {
    const stop = new AbortController(), events: RunEvent[] = [];
    let isQuestionOver = false;
    const run = play([ROLL_BACK, FINISH], {
      signal: stop.signal,
      onEvent: (event) => events.push(event),
      ask: (_question, signal) => new Promise(() => {
        signal.addEventListener('abort', () => (isQuestionOver = true));
        stop.abort(new Error('The visitor has left'));
      }),
    });
    await assert.rejects(run, /The visitor has left/);
    assert.equal(isQuestionOver, true);
    assert.equal(events.at(-1)?.type, 'question');
  });
});

test('nothing happens when a person says no, and the engineer reads it', async () => {
  const { report, files, calls } = await play([ROLL_BACK, GIVE_UP], { ask: async () => ({ approved: false }) });
  assert.deepEqual(calls.map(({ tool }) => tool), ['look_around', 'recent_changes']);
  assert.match(files[1]!.steps[2]!.result, /^A person said no, so it was not done\./);
  assert.deepEqual([report.outcome, report.approved, report.declined, report.repairs], ['called-a-person', 0, 1, []]);
});
