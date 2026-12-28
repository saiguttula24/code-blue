import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import type { Moment, Visitor } from '../../src/hospital/people/floor';
import { feel } from '../../src/hospital/watch/feeling';

const NOW = 60_000;
const helped = (person: number, at = NOW - 2000): Moment => ({ at, place: 'check-in', person, isDone: true });
const failed = (person: number, at = NOW - 3000): Moment => ({ ...helped(person, at), isDone: false });
const waiting = (id: number, seconds: number, isLate = true): Visitor => ({ id, at: 'check-in', state: 'waiting', spot: id, isLate, since: NOW - seconds * 1000, visit: 0 });

function feelCheckIn(people: Visitor[], ...moments: Moment[]) {
  const { state, complaint } = feel('check-in', people, moments, NOW);
  return [state, complaint];
}

describe('an alarm', () => {
  test('counts people and not tries, and for each of them only the last try', () => {
    assert.deepEqual(feelCheckIn([], failed(1), failed(1), failed(2), failed(3), helped(3), helped(4), helped(5)), ['slow', 'Check-in: 2 of 5 people cannot be checked in.']);
  });

  test('is louder when nobody at all can be helped', () => {
    assert.deepEqual(feelCheckIn([], failed(1), failed(2)), ['down', 'Check-in: 2 of 2 people cannot be checked in.']);
  });

  test('says how long people wait when nothing fails', () => {
    assert.deepEqual(feelCheckIn([waiting(1, 12), waiting(2, 7), waiting(3, 1, false)], helped(9)), ['slow', 'Check-in: 2 people wait much longer than usual to be checked in, the longest for 12 s.']);
  });

  test('is not raised for one unlucky person, for another place, or for what is long over', () => {
    assert.deepEqual(feelCheckIn([waiting(1, 20)], helped(2)), ['slow', '']);
    assert.deepEqual(feelCheckIn([], { ...failed(1), place: 'lab' }, { ...failed(2), place: 'lab' }, helped(3)), ['fine', '']);
    assert.deepEqual(feelCheckIn([], failed(1, NOW - 11_000), failed(2, NOW - 10_000)), ['fine', '']);
  });
});
