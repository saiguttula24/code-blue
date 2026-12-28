// A hospital in miniature, made of real software. It has its own time, and nothing in it needs Node or a browser.
//
//   kernel     time and waiting: a clock, tasks, pools, a processor that is shared
//   network    what all programs have in common: requests, badges, releases, settings, crashes, logs
//   records    the database, a real SQLite with 48,000 made-up patients
//   programs   what each program does
//   people     the way of a person from door to door
//   faults     what can be broken, and the harmless changes that look suspicious
//   tools      what an engineer can look at and repair
//   watch      alarms, the pulse, and the check that says whether everything works again
//
// To see how all of this works together, follow one check-in. `people/visit.ts` asks the front desk, `network/network.ts` carries the
// question there, `network/program.ts` lets it in, `programs/front-desk.ts` does the work, and `records/records.ts` knows the patients.

export { explainBreak, FAULTS } from './faults';
export { openHospital } from './hospital';
export { SERVICES } from './services';
