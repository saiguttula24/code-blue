/** What each program can be asked, and what it answers. The analyzer and the insurance belong to other companies. */
export interface OwnQuestions {
  'front-desk': {
    checkIn(person: { desk: string; name: string; born: string }): Visit;
    showTheWay(ticket: number): void;
  };
  rooms: {
    openChart(visit: Visit & { room: string }): Chart;
    refreshChart(visit: Visit): void;
    saveVisit(notes: Visit & { room: string; needsLab: boolean; medicine: string }): void;
    /** Sends the prescriptions that never arrived, and says how many */
    sendAgain(): number;
  };
  lab: {
    testSample(sample: { chair: string; visit: number }): void;
    /** The visits from this number on that have a result */
    finishedSince(visit: number): number[];
    /** Sends the results that are not in the records, and says how many */
    sendAgain(): number;
  };
  pharmacy: {
    prescribe(prescription: Prescription): void;
    handOut(visit: { counter: string; visit: number }): void;
    scanBox(code: number): void;
  };
  records: { query(statement: Statement): Row[] };
  messages: { send(message: { id: string; body: string }): void };
  badges: { signIn(who: string): Badge };
  analyzer: { measure(sample: number): Measured };
  insurance: { checkCard(patient: number): void };
}

export interface Visit {
  visit: number;
  patient: number;
}

export interface Chart {
  name: string;
  born: string;
  allergy: string | null;
  /** The last results, the newest one first */
  earlier: Measured[];
}

export interface Prescription extends Visit {
  medicine: string;
}

export interface Measured {
  glucose: number;
  creatinine: number;
  hemoglobin: number;
}

/** Shows for a short time who somebody is. The times come from the clock of the program `badges`. */
export interface Badge {
  owner: string;
  from: number;
  until: number;
}

export type Value = string | number | null;
export type Row = Record<string, Value>;

export interface Statement {
  sql: string;
  values: Value[];
  user: string;
  password: string;
}

export interface Greeting {
  name: string;
  version: string;
  address: string;
}

/** Everybody also answers to somebody who only wants to know who is there */
type Questions = { [T in Target]: OwnQuestions[T] & { hello(from: string): Greeting } };
export type Target = keyof OwnQuestions;
export type Question<T extends Target> = keyof Questions[T];
export type Input<T extends Target, Q extends Question<T>> = Questions[T][Q] extends (input: infer I) => unknown ? I : never;
export type Answer<T extends Target, Q extends Question<T>> = Questions[T][Q] extends (...input: never[]) => infer A ? A : never;
