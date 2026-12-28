import type { Database, SqlJsStatic } from 'sql.js';

/** All made up. So many visits were there before today, too. */
export const PEOPLE = 48_000;

const FIRST_NAMES = [
  'Ada', 'Aisha', 'Alma', 'Amir', 'Anna', 'Anton', 'Arjun', 'Bella', 'Ben', 'Bruno', 'Carla', 'Chen', 'Clara', 'Daniel', 'David',
  'Diego', 'Dina', 'Elena', 'Eli', 'Emma', 'Erik', 'Farah', 'Felix', 'Grace', 'Hana', 'Hugo', 'Ida', 'Iris', 'Ivan', 'Jack',
  'Jana', 'Jonas', 'Julia', 'Kamal', 'Karin', 'Kenji', 'Lara', 'Leo', 'Lina', 'Lucas', 'Maria', 'Marta', 'Milan', 'Mina', 'Nadia',
  'Nina', 'Noah', 'Olga', 'Omar', 'Oscar', 'Paul', 'Priya', 'Rosa', 'Samuel', 'Sara', 'Sofia', 'Tara', 'Theo', 'Vera', 'Yusuf',
];

/** In every row the second and the fourth name have more than the letters from A to Z */
const FAMILY_NAMES = [
  'Adams', "O'Brien", 'Ahmed', 'García', 'Andersen',
  'Bauer', "D'Angelo", 'Berg', 'Müller', 'Bianchi',
  'Brown', 'Núñez', 'Carter', "O'Connor", 'Chen',
  'Clark', 'Lévy', 'Costa', 'Smith-Jones', 'Das',
  'Davis', 'Schäfer', 'Evans', "O'Neill", 'Fischer',
  'Fofana', 'Kovačová', 'Garner', 'Pérez', 'Gupta',
  'Haddad', "N'Diaye", 'Hansen', 'Jiménez', 'Harris',
  'Hoffmann', 'Bakker-Vos', 'Ito', 'Köhler', 'Iyer',
  'Jackson', "O'Hara", 'Jansen', 'Dvořák', 'Johnson',
  'Kaya', 'Gonçalves', 'Keller', "D'Souza", 'Khan',
  'Kim', 'Sørensen', 'Kumar', 'Martínez', 'Larsen',
  'Lee', "O'Reilly", 'Lopes', 'Weiß', 'Martin',
  'Meyer', 'López', 'Miller', 'Green-Hall', 'Mohamed',
  'Moore', "O'Sullivan", 'Nakamura', 'Jürgens', 'Nowak',
  'Okafor', 'Sánchez', 'Osman', "D'Amico", 'Patel',
  'Popov', 'Løvland', 'Rahman', 'Cruz-Reyes', 'Rao',
  'Reddy', "O'Keefe", 'Rossi', 'Yılmaz', 'Santos',
  'Sato', 'Bélanger', 'Schmidt', 'Hernández', 'Silva',
  'Singh', "O'Malley", 'Tanaka', 'Šimić', 'Taylor',
  'Thomas', 'Fernández', 'Vogel', 'Hall-Baker', 'Wagner',
];

/** Finds the full names of patients in a text */
const NAMES = new RegExp(`(?:${FIRST_NAMES.join('|')}) (?:${FAMILY_NAMES.join('|')})(?![\\p{L}'-])`, 'gu');
export const namesIn = (text: string): string[] => [...new Set(text.match(NAMES))];
export const withoutNames = (text: string): string => text.replace(NAMES, '#');

/** The place stands for the person who works there. A real hospital needs a name for each of them, or its audit log could not say who it was. */
const EMPLOYEES = [
  { role: 'clerk', names: ['desk-1', 'desk-2', 'desk-3', 'desk-4'] },
  { role: 'doctor', names: ['room-1', 'room-2', 'room-3', 'room-4', 'room-5', 'room-6', 'room-7', 'room-8'] },
  { role: 'nurse', names: ['chair-1', 'chair-2', 'chair-3', 'chair-4', 'screen'] },
  { role: 'pharmacist', names: ['counter-1', 'counter-2', 'counter-3', 'counter-4'] },
  { role: 'program', names: ['front-desk', 'rooms', 'lab', 'pharmacy', 'records', 'messages', 'badges'] },
];

/** Nobody else uses this file, so SQLite does not have to lock it or to wait for a disk */
const ALONE = 'PRAGMA locking_mode = EXCLUSIVE; PRAGMA synchronous = OFF; PRAGMA temp_store = MEMORY; PRAGMA cache_size = -8000;';

/** With small pages a full disk is felt at once, because there is hardly any room left in the last page of a table */
const SCHEMA = `
  PRAGMA page_size = 512;
  PRAGMA journal_mode = OFF;
  BEGIN;
  CREATE TABLE employees (name TEXT PRIMARY KEY, role TEXT NOT NULL) WITHOUT ROWID;
  CREATE TABLE patients (id INTEGER PRIMARY KEY, name TEXT NOT NULL, born TEXT NOT NULL, allergy TEXT);
  CREATE TABLE visits (id INTEGER PRIMARY KEY, patient INTEGER NOT NULL, consent TEXT NOT NULL, medicine TEXT);
  CREATE TABLE orders (visit INTEGER PRIMARY KEY, patient INTEGER NOT NULL, doctor TEXT NOT NULL, measured TEXT);
  CREATE TABLE results (visit INTEGER PRIMARY KEY, patient INTEGER NOT NULL, glucose REAL, creatinine REAL, hemoglobin REAL, message TEXT);
  CREATE TABLE prescriptions (visit INTEGER PRIMARY KEY, patient INTEGER NOT NULL, medicine TEXT NOT NULL, handed_out TEXT);
`;

/** Every name eight times. The town is old: every second one was born between 1932 and 1949, the others between 1950 and 2021. */
const PATIENTS = `
  WITH
    first AS MATERIALIZED (SELECT key, value FROM json_each($first)),
    family AS MATERIALIZED (SELECT key, value FROM json_each($family)),
    people AS (
      SELECT eighth.key * 6000 + first.key * 100 + family.key + 1 AS id, first.value || ' ' || family.value AS name
      FROM json_each('[1, 2, 3, 4, 5, 6, 7, 8]') AS eighth CROSS JOIN first CROSS JOIN family
    )
  INSERT INTO patients
  SELECT id, name,
    date(CASE WHEN id % 2 THEN julianday('1932-01-01') + id * 7919 % 6570 ELSE julianday('1950-01-01') + id * 7919 % 26000 END),
    CASE WHEN id % 9 = 0 THEN 'penicillin' WHEN id % 13 = 0 THEN 'ibuprofen' END
  FROM people
`;

/** Every second one had a blood test before. Of the old visits only the last one is here, so that the numbers go on from there. */
const HISTORY = `
  INSERT INTO results
  SELECT id, id * 31 % ${PEOPLE} + 1, 4 + id % 40 / 10.0, 60 + id % 50, 11 + id % 50 / 10.0, NULL
  FROM patients WHERE id > ${PEOPLE / 2};
  INSERT INTO visits VALUES (${PEOPLE}, 1, 'yes', NULL);
  CREATE INDEX patients_by_name ON patients (name);
  CREATE INDEX results_by_patient ON results (patient);
  COMMIT;
`;

function fillTown(sqlite: SqlJsStatic): Uint8Array {
  const database = new sqlite.Database();
  database.run(ALONE + SCHEMA);
  for (const { role, names } of EMPLOYEES) {
    for (const name of names) database.run('INSERT INTO employees VALUES (?, ?)', [name, role]);
  }
  database.run(PATIENTS, { $first: JSON.stringify(FIRST_NAMES), $family: JSON.stringify(FAMILY_NAMES) });
  database.run(HISTORY);
  const file = database.export();
  database.close();
  return file;
}

const filled = new WeakMap<SqlJsStatic, Uint8Array>();

/** Every hospital is in the same town. Its tables are filled once, which takes some hundred milliseconds, and then copied. */
export function openTown(sqlite: SqlJsStatic): Database {
  const file = filled.get(sqlite) ?? fillTown(sqlite);
  filled.set(sqlite, file);
  const database = new sqlite.Database(file);
  // The journal undoes a statement that fails halfway, for example on a full disk
  database.run(`${ALONE} PRAGMA journal_mode = MEMORY;`);
  return database;
}
