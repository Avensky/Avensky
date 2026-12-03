import test from 'node:test';
import assert from 'node:assert/strict';
import harbor from '../../avenlab-server/src/assets/blocks/harbor_loop_colliders.json' with { type: 'json' };
import cycle from '../../avenlab-server/src/assets/weather-cycle.json' with { type: 'json' };
import { tornadoAt, tornadoSite, tornadoSound, surfaceWeatherAt } from '../src/world/tornadoTrack.ts';
import { weatherAt, weatherSchedule, roadWetness } from '../src/world/weather.ts';
import { weatherMix } from '../src/audio/weatherMixer.ts';

const site = tornadoSite({ ...harbor, land_tornado: true });
const { z, radius } = cycle.tornado;
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-6, a + ' differs from ' + b);

test('only the approved installed strip receives a warning and a moving funnel', () => {
  assert.equal(site, true);
  for (const map of [null, harbor, { ...harbor, land_tornado: false }, { map_id: 'harbor_gate', land_tornado: true }]) {
    assert.equal(tornadoSite(map), false);
    assert.equal(tornadoAt(tornadoSite(map), 1014), null);
    assert.deepEqual(surfaceWeatherAt(tornadoSite(map), 1014, -239, z), weatherAt(1014, -239, z));
  }
  assert.equal(tornadoAt(site, 981.99), null);
  assert.equal(tornadoAt(site, 982).strength, 0);
  assert.equal(tornadoAt(site, 990).contact, 0);
  assert.equal(tornadoAt(site, 994).strength, 1);
  assert.equal(tornadoAt(site, 994).x, -310);
  assert.equal(tornadoAt(site, 1034).contact, 0);
  assert.equal(tornadoAt(site, 1035).x, -174);
  assert.equal(tornadoAt(site, 1042), null);
  const earlier = tornadoAt(site, 1017), later = tornadoAt(site, 1017 + weatherSchedule);
  for (const key of Object.keys(earlier)) near(earlier[key], later[key]);
  assert.equal(tornadoAt(site, 1017 - 240), null);
});

test('the dust-to-mist transition follows local rain history across sand and mud', () => {
  assert.ok(tornadoAt(site, 997).wetness < .07);
  assert.ok(tornadoAt(site, 1029).wetness > .55);
  for (let s = 994; s < 1034; s += .25) {
    const event = tornadoAt(site, s);
    near(event.wetness, roadWetness(s, event.x, z));
    assert.ok(event.x - radius >= -334 && event.x + radius <= -154);
    for (const target of [z - radius, z + radius, -270])
      assert.deepEqual(surfaceWeatherAt(site, s, event.x, target), weatherAt(s, event.x, target));
    for (const {position: [x,,pz]} of harbor.authored_layout.spawns)
      assert.deepEqual(surfaceWeatherAt(site, s, x, pz), weatherAt(s, x, pz));
  }
});

test('local gusts rotate smoothly through the center with bounded speed and no rain changes', () => {
  const t = 1014, x = tornadoAt(site, t).x;
  near(x, -242);
  near(surfaceWeatherAt(site, t, x, z).windMps, 0);
  near(surfaceWeatherAt(site, t, x - 4, z).windZ, -18);
  near(surfaceWeatherAt(site, t, x + 4, z).windZ, 18);
  near(surfaceWeatherAt(site, t, x, z + 4).windX, -18);
  for (let d = -12; d <= 12; d += .1) {
    const gust = surfaceWeatherAt(site, t, x + d, z);
    assert.ok(gust.windMps <= 18.000001);
    near(gust.rain, weatherAt(t, x + d, z).rain);
  }
  for (const s of [989, 1037]) {
    const x = tornadoAt(site, s).x;
    assert.deepEqual(surfaceWeatherAt(site, s, x + 2, z), weatherAt(s, x + 2, z));
  }
});

test('a nearby driver can hear the funnel from pavement without receiving its force', () => {
  const t = 1001, x = tornadoAt(site, t).x;
  const funnel = tornadoSound(site, t, x, -270);
  assert.ok(funnel > .9);
  assert.equal(tornadoSound(site, t, x, -550), 0);
  assert.equal(tornadoSound(false, t, x, z), 0);
  assert.equal(tornadoSound(site, 1042, x, z), 0);
  const open = { rain: 0, windMps: 0, speed: 0, funnel, surface: 'street', cabin: false, ambience: 1 };
  assert.ok(weatherMix(open).wind > weatherMix({ ...open, surface: 'roof' }).wind);
  assert.equal(weatherMix({ ...open, ambience: 0 }).wind, 0);
});
