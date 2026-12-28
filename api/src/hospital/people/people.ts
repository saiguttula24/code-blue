import type { Clock } from '../kernel/clock';
import type { Random } from '../kernel/random';
import { sleep, start, type Task } from '../kernel/task';
import type { Network } from '../network/network';
import type { Store } from '../records/store';
import { PEOPLE } from '../records/town';
import { createFloor, type Moment, type Visitor } from './floor';
import type { Patient } from './patient';
import { createVisit } from './visit';

export interface People {
  everybody(): Visitor[];
  readonly moments: readonly Moment[];
  readonly beats: number;
  /** There is no room for them in the house */
  readonly outside: number;
  readonly treated: number;
}

/** More do not fit into the house. When too many wait in front of it, the others drive to another hospital. */
const MOST_INSIDE = 64;
const MOST_OUTSIDE = 40;
/** Some already wait at the door when the hospital opens */
const EARLY_BIRDS = 8;
/** Goes through the town in large steps, so that all kinds of people come evenly */
const STEP = 7919;
const MEDICINES = ['ibuprofen', 'penicillin', 'metformin', 'cetirizine', 'omeprazole'];

export function createPeople(clock: Clock, random: Random, network: Network, store: Store): People {
  const floor = createFloor(clock);
  const visit = createVisit(clock, random, network, floor);
  const first = Math.floor(random.between(0, PEOPLE));
  let count = 0;
  let inside = 0;
  let outside = 0;
  let treated = 0;

  function* arrive(): Task {
    for (;;) {
      yield* sleep(count < EARLY_BIRDS ? 400 : random.between(700, 1200));
      if (inside < MOST_INSIDE) letIn();
      else if (outside < MOST_OUTSIDE) outside++;
    }
  }

  function letIn(): void {
    inside++;
    start(clock, comeAndGo());
  }

  function* comeAndGo(): Task {
    yield* visit(nextPatient());
    inside--;
    treated++;
    if (outside === 0) return;
    outside--;
    letIn();
  }

  function nextPatient(): Patient {
    const number = 1 + ((first + count * STEP) % PEOPLE);
    const [person] = store.run('SELECT name, born FROM patients WHERE id = ?', number);
    count++;
    return {
      id: count,
      name: String(person?.name),
      born: String(person?.born),
      needsLab: count % 3 !== 0,
      medicine: random.pick(MEDICINES),
      file: { visit: 0, patient: 0 },
      since: clock.now,
      lateAt: Infinity,
    };
  }

  start(clock, arrive());

  return {
    everybody: floor.everybody,
    moments: floor.moments,
    get beats() {
      return floor.beats;
    },
    get outside() {
      return outside;
    },
    get treated() {
      return treated;
    },
  };
}
