// What the hospital, the engineer, the API and the website share.

// ---------------------------------------------------------------- the hospital

/** The programs of the hospital. Each one runs on its own, and they call each other over the hospital's network. */
export type ServiceName = 'front-desk' | 'rooms' | 'lab' | 'pharmacy' | 'records' | 'messages' | 'badges';

/** Places in the building. The server room is where records, messages and badges run. */
export type Place = 'check-in' | 'waiting-room' | 'doctors' | 'lab' | 'pharmacy' | 'server-room';

export interface Person {
  id: number;
  at: Exclude<Place, 'server-room'> | 'entrance' | 'exit';
  /** served: at a desk, in a doctor's room, on the chair of the lab. waiting: in the queue of this place. */
  state: 'waiting' | 'served';
  /** The place in the queue, or which desk or room it is. Starts at 0. */
  spot: number;
  /** Has waited here much longer than usual */
  isLate: boolean;
}

export interface PlaceView {
  place: Place;
  /** What people notice there: work gets done, it takes too long, or nothing works. It says nothing about the cause. */
  state: 'fine' | 'slow' | 'down';
  waiting: number;
}

export interface ServiceView {
  name: ServiceName;
  state: 'running' | 'starting' | 'crashed' | 'stopped';
  release: string;
  /** Requests per second, the share that failed (0 to 1) and how long 95 of 100 took (milliseconds), all for the last ten seconds */
  requests: number;
  errors: number;
  duration: number;
}

export interface Alarm {
  id: string;
  since: number;
  place: Place;
  /** What people feel, never the cause: 'Check-in: 7 of 10 people cannot be checked in.' */
  text: string;
}

/** The hospital as the page draws it, a few times a second. Times are milliseconds since the hospital has opened. */
export interface Snapshot {
  now: number;
  /** At most 64. Whoever does not fit in any more waits outside and is only counted. */
  people: Person[];
  outside: number;
  places: PlaceView[];
  services: ServiceView[];
  alarms: Alarm[];
  /** How much of its usual work the hospital gets done, 0 to 100 */
  pulse: number;
  /** Counts every finished piece of work: a check-in, a visit, a result, a prescription. The pulse line draws one beat for each. */
  beats: number;
  /** People who went home treated */
  treated: number;
  /** People who had to wait much longer than usual since the last break */
  affected: number;
}

export type FaultId =
  | 'crash' | 'bad-release' | 'flood' | 'missing-index' | 'full-disk' | 'stuck-report' | 'old-password'
  | 'wrong-clock' | 'poison-message' | 'expired-certificate' | 'wrong-units' | 'wrong-address' | 'memory-leak';

/** A way to break the hospital, for the menu. */
export interface Fault {
  id: FaultId;
  /** Where people find it in the menu */
  place: Place;
  /** 'Delete the index of the patient list' */
  title: string;
  /** What that means for somebody who does not know computers, one or two short sentences */
  about: string;
  /** How hard it is to find: 1 easy, 3 hard */
  level: 1 | 2 | 3;
  variants: number;
}

export interface Break {
  fault: FaultId;
  /** Which form of it, starting at 0 */
  variant?: number;
}

/** Looks at the whole hospital from outside. The engineer cannot influence it. */
export interface Check {
  /** All work gets done again, and no cause is left that would strike again */
  isHealthy: boolean;
  /** What is still wrong, in the words of an alarm */
  problems: string[];
  /** What must never happen: 'Four lab results are lost.' A repair with harm is not a repair. */
  harm: string[];
}

/** For visitors who want to look for themselves */
export interface ServiceDetails extends ServiceView {
  /** One sentence for people: 'Checks people in.' */
  about: string;
  settings: { name: string; value: string }[];
  /** The newest line last, at most 30 */
  log: LogLine[];
}

export interface LogLine {
  at: number;
  level: 'info' | 'warning' | 'error';
  text: string;
}

export interface Hospital {
  /** Lets time pass. Nothing happens by itself. */
  run(milliseconds: number): void;
  snapshot(): Snapshot;
  /** Changes only the cause. Everything else follows. */
  break(...breaks: Break[]): void;
  /** Carries out a tool. The answer comes when enough time has passed. */
  use(call: ToolCall, done: (result: ToolResult) => void): void;
  check(): Check;
  look(service: ServiceName): ServiceDetails;
  /** Somebody types this at a kiosk. It ends up in a log that the engineer reads. */
  leaveMessage(text: string): void;
}

// ---------------------------------------------------------------- the tools of the engineer

export type LookingTool =
  /** Alarms and one line for every program */
  | 'look_around'
  /** service, contains (optional): the log of the last half minute, equal lines counted */
  | 'read_log'
  /** service: settings, release, memory, clock, restarts, who sends requests, open requests */
  | 'check_service'
  /** The last releases, settings and other changes, with time and author */
  | 'recent_changes'
  /** Slow searches and how they are done, sessions and locks, indexes, what fills the disk */
  | 'check_database'
  /** What waits in the queue, the message at the front, how often it failed */
  | 'check_queue'
  /** from, to: tries one call and says who answered, how long it took, badge, certificate */
  | 'test_connection';

export type RepairTool =
  /** service: starts it again, also if it was switched off */
  | 'restart'
  /** service: back to the release before */
  | 'roll_back'
  /** service, setting, value */
  | 'change_setting'
  /** table, column */
  | 'create_index'
  /** session: ends a session of the database */
  | 'stop_session'
  /** kind: 'debug-logs', 'old-backups', 'audit-log' and so on */
  | 'delete_files'
  /** message: takes it out of the queue and keeps it for a person */
  | 'set_message_aside'
  /** service: takes the time from the time server */
  | 'set_clock'
  /** sender: refuses requests of one kiosk or device */
  | 'block_sender'
  /** connection: asks for a new certificate */
  | 'renew_certificate'
  /** what: 'prescriptions' or 'results' that did not arrive, or are held back */
  | 'send_again';

export type FinalTool =
  /** cause, prevention: the engineer believes that everything works again */
  | 'finish'
  /** reason: the engineer cannot go on alone */
  | 'call_a_person';

export type ToolName = LookingTool | RepairTool | FinalTool;

/** All arguments are plain text, which every model gets right. */
export interface ToolCall {
  tool: ToolName;
  args: Record<string, string>;
}

export interface ToolResult {
  /** false: the tool could not do it, and the text says why */
  ok: boolean;
  /** At most 900 characters */
  text: string;
  /** Names of patients in the text. The gate hides them before the AI reads it. */
  private: string[];
}

// ---------------------------------------------------------------- the engineer

/** What the engineer decides in one step. The sentences are for people who watch. */
export interface Decision {
  /** What the last result shows. Empty in the first step. */
  learned: string;
  /** What is probably broken, and how sure that is: 0 to 100 */
  suspect: string;
  sure: number;
  /** Why this is the next step */
  why: string;
  call: ToolCall;
}

export interface Step extends Decision {
  /** Starts at 1 */
  number: number;
  /** routine: the code always does this first, without the AI. second-opinion: a stronger model has decided this step. */
  by?: 'routine' | 'second-opinion';
  /** Answers of the AI before this one that could not be carried out, and why */
  rejected?: { call: string; reason: string }[];
  /** When the result was there, in milliseconds since the engineer was called */
  at: number;
  /** free: allowed without asking. refused: forbidden by the code, or not possible. */
  gate: 'free' | 'approved' | 'declined' | 'refused';
  ok: boolean;
  /** Exactly what the AI gets to read, with hidden names */
  result: string;
}

/** Everything the AI knows. It gets nothing else. */
export interface CaseFile {
  alarms: string[];
  steps: Step[];
}

export interface Decided {
  decision: Decision;
  model: string;
  /** A stronger model has decided this step. Only the server knows, and the loop copies it into the step. */
  by?: 'second-opinion';
  /** Only the server knows these as well */
  rejected?: Step['rejected'];
  units: number;
  /** Milliseconds */
  thinking: number;
}

export type Decide = (file: CaseFile, signal: AbortSignal) => Promise<Decided>;

/** What a person decides about. Written by code from the call, so the AI cannot make it sound harmless. */
export interface Question {
  id: string;
  call: ToolCall;
  /** 'Go back to release 2.3 of the front desk?' */
  title: string;
  /** What happens when it is done, also the unpleasant part */
  effect: string;
  undo: string;
  /** The engineer's reason, in its own words */
  why: string;
}

export interface Report {
  /** no-answer: the steps were used up, or the AI could not be reached */
  outcome: 'repaired' | 'called-a-person' | 'no-answer';
  /** One sentence each, checked against what really happened in the run. Empty if the engineer does not know. */
  cause: string;
  prevention: string;
  /** What changed something, in words: 'Went back to release 2.3 of the front desk' */
  repairs: string[];
  /** From the alarm to the end */
  seconds: number;
  steps: number;
  approved: number;
  declined: number;
  refused: number;
  affected: number;
  harm: string[];
  model: string;
  units: number;
}

/** What the page hears while the engineer works */
export type RunEvent =
  | { type: 'thinking'; number: number }
  | { type: 'decided'; number: number; decision: Decision }
  | { type: 'question'; number: number; question: Question }
  | { type: 'answered'; number: number; approved: boolean }
  | { type: 'step'; step: Step }
  | { type: 'end'; report: Report };

/** A saved run. Its decisions are played again on a living hospital, and the repairs really happen there. */
export interface Recording {
  /** 'missing-index-0', 'crash-1+flood-0' */
  id: string;
  breaks: Break[];
  seed: number;
  /** '2026-12-28' */
  date: string;
  alarms: string[];
  steps: (Step & { thinking: number })[];
  report: Report;
}

/** One line of the measuring, without the steps */
export type Result = Pick<Recording, 'id' | 'breaks' | 'report'>;

export interface Measuring {
  date: string;
  model: string;
  results: Result[];
  /** The same breakdowns with a script that restarts whatever is red */
  script: { id: string; isRepaired: boolean; seconds: number }[];
  /** Some of the breakdowns with the same model, but without a part of the help that it gets */
  comparisons?: { name: string; repaired: number; of: number }[];
}

// ---------------------------------------------------------------- requests

/** POST /api/runs */
export interface NewRun {
  /** Signed, good for one run and a limited number of steps */
  pass: string;
  left: number;
}

/** POST /api/steps answers with Decided */
export interface StepRequest {
  pass: string;
  file: CaseFile;
}

/** Every answer other than success. The text is written for the visitor. */
export interface Problem {
  reason: 'limit' | 'used-up' | 'not-available' | 'bad-request' | 'failed';
  text: string;
}

/** GET /api/status */
export interface Status {
  /** Whether live runs are possible right now */
  available: boolean;
  /** Live runs that this visitor has left today */
  left: number;
  /** Since the page is online */
  broken: number;
  repaired: number;
}

/** POST /api/outcomes */
export interface Outcome {
  kind: 'live' | 'saved';
  isRepaired: boolean;
}
