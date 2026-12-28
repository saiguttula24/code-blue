import { TestBed } from '@angular/core/testing';
import type {
  Break,
  Decide,
  Decision,
  Recording,
  Snapshot,
  ToolCall,
} from '../../../../api/src/contract';
import { ROUTINE } from '../../../../api/src/agent/tools';
import { HospitalLink } from '../hospital/hospital-link';
import { type Engineer, Runs } from '../runs/runs';
import { OffTheRecord } from '../runs/saved';
import { isRepaired, Visit } from './visit';

const BREAK: Break[] = [{ fault: 'missing-index', variant: 0 }];
const decision = (tool: ToolCall['tool'], args: ToolCall['args'] = {}): Decision => ({
  learned: 'something',
  suspect: 'The index is gone.',
  sure: 80,
  why: 'It helps.',
  call: { tool, args },
});
/** The code does this at the beginning of every run, without asking the AI. */
const FIRST_LOOKS = ROUTINE.map(({ tool }) => tool);
const LOOK = decision('look_around');
const REPAIR = decision('create_index', { table: 'patients', column: 'birthday' });
const FINISH = decision('finish', { cause: 'The index was gone.', prevention: 'Look at it.' });

/** Rings the alarm when the test wants it, and works again after `create_index` */
class FakeHospital {
  opened = 0;
  isBroken = false;
  used: string[] = [];
  private alarms: { text: string; since: number }[] = [];
  now = () => Date.now();
  snapshot = () => ({ now: Date.now(), alarms: this.alarms, affected: 3 }) as unknown as Snapshot;
  open = async () => {
    this.opened++;
    this.isBroken = false;
    this.alarms = [];
  };
  break = () => (this.isBroken = true);
  ring = () => (this.alarms = [{ text: 'Nobody gets in.', since: Date.now() }]);
  until = async (isIt: (snapshot: Snapshot) => boolean, signal?: AbortSignal) => {
    while (!isIt(this.snapshot())) {
      await new Promise((resolve) => setTimeout(resolve, 100));
      signal?.throwIfAborted();
    }
    return this.snapshot();
  };
  use = async ({ tool }: ToolCall) => {
    this.used.push(tool);
    if (tool === 'create_index') this.isBroken = false;
    return { ok: true, text: 'done', private: [] };
  };
  check = async () => ({
    isHealthy: !this.isBroken,
    problems: this.isBroken ? ['Nobody gets in.'] : [],
    harm: [],
  });
}

const thinkingOf =
  (decisions: Decision[]): Decide =>
  async ({ steps }) => {
    const next = decisions[steps.filter(({ by }) => by !== 'routine').length];
    if (!next) throw new Error('no answer');
    return { decision: next, model: 'some-model', units: 10, thinking: 5 };
  };

function setUp(engineer?: Engineer, saved?: Engineer) {
  const hospital = new FakeHospital();
  const counted: unknown[] = [];
  const runs = {
    load: async () => undefined,
    chooseFromMenu: () => BREAK,
    callEngineer: async () => engineer,
    callSaved: async () => saved,
    count: (outcome: unknown) => counted.push(outcome),
  };
  TestBed.configureTestingModule({
    providers: [
      { provide: HospitalLink, useValue: hospital },
      { provide: Runs, useValue: runs },
    ],
  });
  return { visit: TestBed.inject(Visit), hospital, counted };
}

const live = (...decisions: Decision[]): Engineer => ({
  kind: 'live',
  decide: thinkingOf(decisions),
});
/** The gate waits 15 minutes for an answer. */
const TOO_LONG = 16 * 60_000;
/** Lets this many milliseconds pass. The log of the gate signs its entries in real time, so we sign something too. */
async function pass(milliseconds = 0): Promise<void> {
  for (let passed = 0; passed <= milliseconds; passed += 250) {
    await vi.advanceTimersByTimeAsync(Math.min(250, milliseconds));
    await crypto.subtle.digest('SHA-256', new Uint8Array(1));
  }
}

describe('a visit', () => {
  beforeAll(() => import('../../../../api/src/agent/repair'));
  beforeEach(() => void vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] }));
  afterEach(() => void vi.useRealTimers());

  it('breaks the hospital at once, and calls the engineer when the alarm goes off', async () => {
    const { visit, hospital } = setUp(live(LOOK));
    void visit.breakThese(['missing-index']);
    await pass();
    expect(visit.phase()).toBe('broken');
    expect(hospital.isBroken).toBe(true);
    expect(visit.caseFile().entries).toHaveLength(0);
    hospital.ring();
    await pass(4000);
    expect(visit.phase()).toBe('repairing');
  });

  it('stops before a risky step until the visitor has answered', async () => {
    const { visit, hospital } = setUp(live(LOOK, REPAIR, FINISH));
    void visit.breakThese(['missing-index']);
    await pass();
    hospital.ring();
    await pass(60_000);
    expect(visit.phase()).toBe('asking');
    expect(visit.question()?.title).toContain('birthday');
    expect(hospital.used).toEqual([...FIRST_LOOKS, 'look_around']);

    visit.answer(true);
    await pass(20_000);
    expect(hospital.used).toEqual([...FIRST_LOOKS, 'look_around', 'create_index']);
    expect(visit.phase()).toBe('ended');
    expect(isRepaired(visit.ending())).toBe(true);
    expect(visit.moments().map(({ what }) => what)).toEqual(['broken', 'alarm', 'yes', 'end']);
  });

  it('does not do what the visitor has refused, and lets the engineer go on', async () => {
    const { visit, hospital } = setUp(
      live(REPAIR, LOOK, decision('call_a_person', { reason: 'I am stuck.' })),
    );
    void visit.breakThese(['missing-index']);
    await pass();
    hospital.ring();
    await pass(10_000);
    visit.answer(false);
    await pass(20_000);
    expect(hospital.used).toEqual([...FIRST_LOOKS, 'look_around']);
    expect(visit.ending()?.report).toMatchObject({ outcome: 'called-a-person', declined: 1 });
    expect(isRepaired(visit.ending())).toBe(false);
  });

  it('believes the check and not the engineer', async () => {
    const { visit, hospital, counted } = setUp(live(FINISH, LOOK, FINISH));
    void visit.breakThese(['missing-index']);
    await pass();
    hospital.ring();
    await pass(60_000);
    expect(visit.phase()).toBe('ended');
    expect(isRepaired(visit.ending())).toBe(false);
    expect(counted).toEqual([{ kind: 'live', isRepaired: false }]);
  });

  it('says that nobody could come if there is no engineer', async () => {
    const { visit, hospital } = setUp(undefined);
    void visit.breakThese(['missing-index']);
    await pass();
    hospital.ring();
    await pass(10_000);
    expect(visit.ending()).toMatchObject({ because: 'no-engineer' });
  });

  it('says that the AI has stopped answering if it does so in the middle', async () => {
    const { visit, hospital } = setUp(live(LOOK));
    void visit.breakThese(['missing-index']);
    await pass();
    hospital.ring();
    await pass(20_000);
    expect(visit.ending()?.because).toBe('no-ai');
  });

  /** A saved run that went on after a yes: it asks, and knows nothing about any other answer. */
  async function askInSavedRun() {
    const decide: Decide = async (file, signal) => {
      if (file.steps.at(-1)?.gate === 'declined') throw new OffTheRecord('declined');
      return thinkingOf([REPAIR])(file, signal);
    };
    const recording = { report: { units: 60 } } as Recording;
    const { visit, hospital } = setUp({ kind: 'saved', decide, recording });
    void visit.breakThese(['missing-index']);
    await pass();
    hospital.ring();
    await pass(10_000);
    expect(visit.phase()).toBe('asking');
    return visit;
  }

  it('plays the saved run of the same break if the live AI fails before its first step', async () => {
    const recording = {} as Recording;
    const saved: Engineer = {
      kind: 'saved',
      recording,
      decide: thinkingOf([LOOK, REPAIR, FINISH]),
    };
    const { visit, hospital, counted } = setUp(live(), saved);
    void visit.breakThese(['missing-index']);
    await pass();
    hospital.ring();
    await pass(30_000);
    expect(visit.engineer()?.kind).toBe('saved');
    visit.answer(true);
    await pass(30_000);
    expect(visit.phase()).toBe('ended');
    expect(counted).toEqual([{ kind: 'saved', isRepaired: true }]);
  });

  it('does not change to a saved run once the live AI has begun', async () => {
    const saved: Engineer = {
      kind: 'saved',
      recording: {} as Recording,
      decide: thinkingOf([LOOK, REPAIR, FINISH]),
    };
    const { visit, hospital } = setUp(live(LOOK), saved);
    void visit.breakThese(['missing-index']);
    await pass();
    hospital.ring();
    await pass(60_000);
    expect(visit.engineer()?.kind).toBe('live');
    expect(visit.ending()?.because).toBe('no-ai');
  });

  it('says that a saved run cannot go on after a no', async () => {
    const visit = await askInSavedRun();
    visit.answer(false);
    await pass(10_000);
    expect(visit.ending()?.because).toBe('declined');
  });

  it('does not say that the visitor has refused something when nobody has answered', async () => {
    const visit = await askInSavedRun();
    await pass(TOO_LONG);
    expect(visit.ending()?.because).toBe('unanswered');
  });

  it('forgets a run that the visitor has left, and opens a new hospital', async () => {
    const { visit, hospital } = setUp(live(LOOK, REPAIR, FINISH));
    void visit.breakThese(['missing-index']);
    await pass();
    hospital.ring();
    await pass(10_000);
    expect(visit.phase()).toBe('asking');
    visit.leave();
    await pass(20_000);
    expect(visit.phase()).toBe('calm');
    expect(visit.question()).toBeUndefined();
    expect(visit.caseFile().entries).toHaveLength(0);
    expect(hospital.opened).toBe(2);
  });

  it('does not wait forever for an answer', async () => {
    const { visit, hospital } = setUp(
      live(REPAIR, decision('call_a_person', { reason: 'I am stuck.' })),
    );
    void visit.breakThese(['missing-index']);
    await pass();
    hospital.ring();
    await pass(10_000);
    expect(visit.phase()).toBe('asking');
    await pass(TOO_LONG);
    expect(visit.question()).toBeUndefined();
    expect(visit.ending()?.report).toMatchObject({ outcome: 'called-a-person', declined: 1 });
  });

  it('breaks the new hospital and not the old one when somebody is quick', async () => {
    const { visit, hospital } = setUp(live(LOOK));
    void visit.breakThese(['missing-index']);
    await pass();
    visit.leave();
    void visit.breakThese(['missing-index']);
    await pass();
    expect(visit.phase()).toBe('broken');
    expect(hospital.isBroken).toBe(true);
  });

  it('does not count the time of an old alarm that still rings', async () => {
    const { visit, hospital } = setUp(live(REPAIR, FINISH));
    visit.start();
    await pass();
    hospital.ring();
    await pass(30_000);
    void visit.breakThese(['missing-index']);
    await pass(10_000);
    visit.answer(true);
    await pass(20_000);
    expect(visit.ending()?.report?.seconds).toBeLessThan(15);
    const [broken, alarm] = visit.moments();
    expect(alarm.at).toBeGreaterThanOrEqual(broken.at);
  });

  it('goes on in the same hospital after a repair', async () => {
    const { visit, hospital } = setUp(live(REPAIR, FINISH));
    void visit.breakThese(['missing-index']);
    await pass();
    hospital.ring();
    await pass(10_000);
    visit.answer(true);
    await pass(20_000);
    visit.leave();
    expect(visit.phase()).toBe('calm');
    expect(hospital.opened).toBe(1);
  });
});
