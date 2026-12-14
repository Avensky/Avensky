import assert from 'node:assert/strict';
import test from 'node:test';
import harbor from '../../avenlab-server/src/assets/blocks/harbor_loop_colliders.json' with { type: 'json' };
import { afterRain, breakers, gust } from '../src/world/landscapeWeather.ts';
import { reliefFor } from '../src/world/terrainWeather.ts';
import { weatherAt, weatherSchedule } from '../src/world/weather.ts';
import { swellHeight } from '../src/world/coastalWaves.ts';

test('the bow follows the departing front from the liner to the headland and fades before night', () => {
  assert.ok(afterRain(205,-940,-82,0) > .95);
  assert.equal(afterRain(205,-640,-82,0),0);
  assert.ok(afterRain(215,-640,-82,0) > .95);
  assert.equal(afterRain(215,-640,-82,1),0);
  assert.equal(afterRain(265,-640,-82,0),0);
  for (let t=0; t<weatherSchedule; t+=.5) {
    const light=afterRain(t,-631,-8,0);
    assert.ok(light>=0 && light<=1);
    assert.ok(Math.abs(light-afterRain(t+weatherSchedule,-631,-8,0))<1e-10);
    if (weatherAt(t,-631,-8).rain>.55) assert.equal(light,0);
  }
});

test('pine gusts are spatially staggered and do not flip against the wind', () => {
  assert.notEqual(gust(2,0,0),gust(2,10,0));
  for (let t=0; t<30; t+=.1) {
    const g=gust(t,30,-15);
    assert.ok(g>=.55 && g<=1.01);
    assert.ok(Math.abs(g-gust(t+weatherSchedule,30,-15))<1e-10);
  }
});

test('the western shore breaks at real wave crests and leaves open tile seams alone', () => {
  const sites=breakers(reliefFor(harbor),-8,harbor.authored_layout.objects);
  const site=sites.find(p=>p.x===-622 && p.z===0);
  assert.equal(site.dx,-1);
  assert.ok(swellHeight(site.x,site.z,254)>.68);
  assert.ok(swellHeight(site.x,site.z,260)<.18);
  assert.ok(!sites.some(p=>p.x<-700));
  assert.deepEqual(breakers(reliefFor(harbor),-8,[]),[]);
});

test('only rocks crossing a coastal water surface can seed spray on an empty grid', () => {
  const rock={piece:'scenic-rock',position:[0,-1,0],size:[2,2,2]};
  const sea={piece:'coastal-water-visual',position:[0,-1,0],size:[12,1,12],yaw:30};
  assert.equal(breakers(undefined,0,[rock,sea]).length,1);
  for (const position of [[0,3,0],[0,-5,0],[50,0,0]])
    assert.deepEqual(breakers(undefined,0,[{...rock,position},sea]),[]);
  assert.deepEqual(breakers(undefined,0,[rock,{...sea,piece:'excavated-water'}]),[]);
});
