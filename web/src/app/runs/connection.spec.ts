import { TestBed } from '@angular/core/testing';
import { Connection } from './connection';

const goOffline = () => vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
const { signal } = new AbortController();

describe('the connection', () => {
  afterEach(() => vi.restoreAllMocks());

  it('lets everything pass while the browser is online', async () => {
    const connection = TestBed.inject(Connection);
    await connection.wait(signal);
    expect(connection.isLost()).toBe(false);
  });

  it('holds the run until the browser is online again', async () => {
    goOffline();
    const connection = TestBed.inject(Connection);
    const waiting = connection.wait(signal);
    expect(connection.isLost()).toBe(true);
    window.dispatchEvent(new Event('online'));
    await waiting;
    expect(connection.isLost()).toBe(false);
  });

  it('does not hold somebody who leaves', async () => {
    goOffline();
    const leaving = new AbortController();
    const waiting = TestBed.inject(Connection).wait(leaving.signal);
    leaving.abort(new Error('left'));
    await expect(waiting).rejects.toThrow('left');
  });
});
