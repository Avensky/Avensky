import assert from 'node:assert/strict';
import test from 'node:test';
import harbor from '../../avenlab-server/src/assets/blocks/harbor_loop_colliders.json' with { type: 'json' };
import { reliefFor, shoreMask } from '../src/world/terrainWeather.ts';
import { surfaceWeatherAt } from '../src/world/tornadoTrack.ts';
import { visibilityAt } from '../src/world/visibility.ts';
import { terrainPatch } from '../src/worldBuilder/document/terrainGrid.ts';

test('same Harbor wind probes as the physics server, in both directions', () => {
  const field = reliefFor(harbor);
  assert.equal(field, reliefFor(harbor));
  assert.equal(field.exposure(-455, 2, 0, 10, 0), .48);
  assert.equal(field.exposure(-455, 2, 0, -10, 0), 1);
  assert.ok(Math.abs(field.exposure(-631, 22, 0, -10, 0) - .596596) < .00001);
  assert.equal(field.exposure(-455, 32, 0, -10, 0), 1.16);
  assert.equal(field.exposure(-855, -7, 0, 10, 0), 1);
  for (let t = 0; t < 1200; t += 2) {
    const local = surfaceWeatherAt(false, t, -455, 32, 0, harbor);
    const base = surfaceWeatherAt(false, t, -455, 32, 0);
    assert.equal(local.rain, base.rain);
    assert.equal(local.swell, base.swell);
    assert.ok(local.windMps <= 20.00001);
  }
});

test('a rotated World Builder slope follows a moved grid anchor and a new revision', () => {
  const patch = terrainPatch('ridge', 'Ridge', [
    [[-48,0,-48],[48,48,-48]], [[-48,0,48],[48,48,48]],
  ], '#999999');
  const map = { cell: [120,120], layout: {kind:'fixed_grid',origin:[1,-1]},
    authored_layout: {repeat:false,objects:[{...patch,yaw:90}]} };
  const field = reliefFor(map);
  assert.equal(field.sample(120,-144,0),36);
  assert.equal(field.sample(120,-96,0),12);
  assert.equal(field.sample(0,0,0),0);
  const cleared = reliefFor({...map,authored_layout:{repeat:false,objects:[]}});
  assert.equal(cleared.exposure(120,2,-108,0,10),1);
  assert.equal(reliefFor({...map,authored_layout:{repeat:true,objects:[patch]}}),undefined);
});

test('low fog gathers under the bluff without dimming clear weather or the crest', () => {
  const field = reliefFor(harbor);
  const sheltered = field.basin(-455,2,0);
  const view = (fog,basin) => visibilityAt(2,-8,{rain:0,cloud:.38,fog},60,1100,basin);
  assert.ok(sheltered > 0);
  assert.equal(field.basin(-540,56,0),0);
  assert.ok(view(1,sheltered).far < view(1,0).far);
  assert.deepEqual(view(0,sheltered),view(0,0));
});

test('whitecaps follow emerged land across the sea tile seam and vanish offshore', () => {
  const field = reliefFor(harbor);
  const {pixels,size,x,z,span} = shoreMask(field,-8);
  const at = (a,b) => pixels[Math.floor((b-z)*size/span)*size+Math.floor((a-x)*size/span)];
  assert.ok(at(-625,-1)>at(-636,-1));
  assert.equal(at(-625,-1),at(-625,1));
  assert.equal(at(-660,0),0);
  assert.equal(at(0,0),0);
  assert.equal(shoreMask(field,60).pixels[0],0);
});
