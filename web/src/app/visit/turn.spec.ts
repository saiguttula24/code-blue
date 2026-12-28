import { signal } from '@angular/core';
import { holdWhile } from './turn';

describe('what belongs to a scene', () => {
  it('waits for the turn of the page, and stays until the next one', () => {
    const [scene, question] = [signal('repairing'), signal<string | undefined>(undefined)];
    const shown = holdWhile(() => scene() === 'asking', question);
    question.set('Restart it?');
    expect(shown()).toBeUndefined();
    scene.set('asking');
    expect(shown()).toBe('Restart it?');
    question.set(undefined);
    expect(shown()).toBe('Restart it?');
    scene.set('repairing');
    expect(shown()).toBeUndefined();
  });
});
