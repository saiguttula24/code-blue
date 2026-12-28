import type {
  Break,
  Check,
  Fault,
  Place,
  ServiceDetails,
  ServiceName,
  Snapshot,
  ToolCall,
  ToolResult,
} from '../../../../api/src/contract';
import type { Beat } from '../pulse/heartbeat';

/** What the page tells the worker in which the hospital runs */
export type Order =
  | { type: 'open'; seed: number }
  | { type: 'pause'; isPaused: boolean }
  | { type: 'break'; breaks: Break[] }
  | { type: 'use'; id: number; call: ToolCall }
  | { type: 'check'; id: number }
  /** From now on every view brings the details of this program */
  | { type: 'look'; service?: ServiceName }
  | { type: 'leave-message'; text: string };

export interface Program {
  name: ServiceName;
  title: string;
  place: Place;
  /** 'Checks people in.' */
  about: string;
}

/** What was really broken, and what repairs it. Only the visitor hears this. */
export interface Truth {
  cause: string;
  repair: string;
}

/** What the page hears from it */
export type News =
  /** Once, before the first view */
  | { type: 'directory'; faults: Fault[]; programs: Program[] }
  | { type: 'broken'; truths: Truth[] }
  | { type: 'view'; snapshot: Snapshot; beats: Beat[]; details?: ServiceDetails }
  | { type: 'answer'; id: number; value: ToolResult | Check }
  | { type: 'broken-down'; reason: string };
