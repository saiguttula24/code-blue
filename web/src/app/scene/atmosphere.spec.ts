import type { Place, PlaceView } from '../../../../api/src/contract';
import { Atmosphere } from './atmosphere';
import { ROOMS, lineNumber } from './floor-plan';

const PLACES: Place[] = ['check-in', 'waiting-room', 'doctors', 'lab', 'pharmacy', 'server-room'];
const house = (states: Partial<Record<Place, PlaceView['state']>> = {}): PlaceView[] =>
  PLACES.map((place) => ({ place, state: states[place] ?? 'fine', waiting: 0 }));

function pass(atmosphere: Atmosphere, seconds: number): void {
  for (let time = 0; time < seconds; time += 1 / 60) atmosphere.step(1 / 60, time);
}

describe('the light of the model', () => {
  it('goes out in the room that is down, and only there', () => {
    const atmosphere = new Atmosphere(false);
    atmosphere.show(house({ lab: 'down' }), []);
    pass(atmosphere, 3);
    const { glows } = atmosphere.uniforms;
    ROOMS.forEach(({ place }, i) => {
      if (place === 'lab') expect(glows.value[i + 1].x).toBeLessThan(0.001);
      else expect(glows.value[i + 1].x).toBeGreaterThan(0.05);
    });
  });

  it('takes the color of a line away from its end, and brings it back from the entrance', () => {
    const atmosphere = new Atmosphere(false);
    const line = atmosphere.uniforms.lines.value[lineNumber('pharmacy')];
    const colorAt = (along: number) => (along < line.z ? line.x : line.y);

    atmosphere.show(house({ pharmacy: 'down' }), []);
    pass(atmosphere, 0.4);
    expect([colorAt(0.1), colorAt(0.9)]).toEqual([1, 0]);
    pass(atmosphere, 1);
    expect(colorAt(0.1)).toBe(0);

    atmosphere.show(house(), []);
    pass(atmosphere, 0.4);
    expect([colorAt(0.1), colorAt(0.9)]).toEqual([1, 0]);
    pass(atmosphere, 1);
    expect(colorAt(0.9)).toBe(1);
  });

  it('comes back in a wave that begins where the trouble was', () => {
    const atmosphere = new Atmosphere(false);
    atmosphere.show(house({ lab: 'down' }), []);
    atmosphere.setMood('alarm');
    pass(atmosphere, 5);
    expect(atmosphere.darkness).toBe(1);

    atmosphere.show(house(), []);
    atmosphere.setMood('repaired');
    const [inTheLab, farAway] = [
      { x: 13, z: 7 },
      { x: 1, z: 1 },
    ];
    expect(atmosphere.arrivalAt(inTheLab)).toBeLessThan(0.2);
    expect(atmosphere.arrivalAt(farAway)).toBeGreaterThan(1);
    pass(atmosphere, 4);
    expect(atmosphere.isNight).toBe(false);
  });

  it('changes at once for people who want less motion', () => {
    const atmosphere = new Atmosphere(true);
    atmosphere.setMood('alarm');
    atmosphere.step(0, 0);
    expect(atmosphere.uniforms.calm.value.toArray()).toEqual([0, 0]);
  });
});
