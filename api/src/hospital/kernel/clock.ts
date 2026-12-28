/** The time of the hospital, in milliseconds since it has opened. It stands still until somebody calls `run`. */
export interface Clock {
  readonly now: number;
  /** Does something later, and returns how to call it off */
  after(ms: number, action: () => void): () => void;
  run(ms: number): void;
}

interface Appointment {
  at: number;
  action: () => void;
}

const nothing = () => {};

export function createClock(): Clock {
  /** The last one comes first, so that the next one is at the end */
  const appointments: Appointment[] = [];
  let now = 0;

  /** Behind everything that happens later, and in front of what was planned earlier for the same moment */
  function placeOf(at: number): number {
    let low = 0;
    let high = appointments.length;
    while (low < high) {
      const middle = (low + high) >> 1;
      if ((appointments[middle]?.at ?? 0) > at) low = middle + 1;
      else high = middle;
    }
    return low;
  }

  return {
    get now() {
      return now;
    },
    after(ms, action) {
      const appointment = { at: now + Math.ceil(Math.max(0, ms)), action };
      appointments.splice(placeOf(appointment.at), 0, appointment);
      return () => {
        appointment.action = nothing;
      };
    },
    run(ms) {
      const end = now + ms;
      for (let next = appointments.at(-1); next && next.at <= end; next = appointments.at(-1)) {
        appointments.pop();
        now = next.at;
        next.action();
      }
      now = end;
    },
  };
}
