import type { Place } from '../../../../api/src/contract';

/**
 * The colors of the lines on the floor, also for thick lines on nearly white paper: at least 3.6 to 1.
 * Blue is missing on purpose. It belongs to the emergency and to the engineer.
 */
export const LINE_COLORS: Record<Place, string> = {
  'check-in': '#b8780f',
  'waiting-room': '#8a6a4f',
  doctors: '#c4503a',
  lab: '#4b8558',
  pharmacy: '#8b4a78',
  'server-room': '#5f5b57',
};
