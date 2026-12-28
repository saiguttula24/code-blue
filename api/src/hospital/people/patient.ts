import type { Visit } from '../network/requests';

/** Somebody who has come to the hospital today */
export interface Patient {
  id: number;
  name: string;
  born: string;
  needsLab: boolean;
  medicine: string;
  /** Known after the check-in */
  file: Visit;
  /** Since when they have waited for the next thing, and when that is much longer than usual */
  since: number;
  lateAt: number;
}
