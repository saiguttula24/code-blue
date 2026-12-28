import type { Place, ServiceName } from '../contract';

/** The programs in words for people */
export const SERVICES: Record<ServiceName, { title: string; about: string; place: Place }> = {
  'front-desk': { title: 'Front desk', about: 'Checks people in and prints their wristbands.', place: 'check-in' },
  rooms: { title: 'Doctors', about: 'Opens the charts of the patients and saves what the doctors decide.', place: 'doctors' },
  lab: { title: 'Lab', about: 'Has blood tested by the analyzer and sends the results.', place: 'lab' },
  pharmacy: { title: 'Pharmacy', about: 'Takes prescriptions, checks allergies and hands out medicine.', place: 'pharmacy' },
  records: { title: 'Records', about: 'The database with all patients, visits, results and prescriptions.', place: 'server-room' },
  messages: { title: 'Messages', about: 'Carries results from the lab to the records, one after the other.', place: 'server-room' },
  badges: { title: 'Badges', about: 'Lets employees and programs in, with badges that are valid for one minute.', place: 'server-room' },
};
