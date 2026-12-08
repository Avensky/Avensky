import assert from 'node:assert/strict';
import test from 'node:test';
import frame from '../src/worldBuilder/generation/binationalFrame.json' with {type:'json'};
import {sanDiegoGolf} from '../src/worldBuilder/generation/sanDiegoGolf.ts';
import {sanDiegoWaterfront} from '../src/worldBuilder/generation/sanDiegoWaterfront.ts';
import {sanDiegoDistricts} from '../src/worldBuilder/generation/sanDiegoDistricts.ts';

test('golf venue pins have unique atlas identities and a sourced arrival point within the regional frame', () => {
  const existing=new Set([...sanDiegoWaterfront,...sanDiegoDistricts].map(p=>p.id));
  const pins=new Set(), [west,south,east,north]=frame.bounds;
  for(const site of sanDiegoGolf) {
    assert.ok(!existing.has(site.id),site.id);
    existing.add(site.id);
    const pin=[site.lon,site.lat].join(',');
    assert.ok(!pins.has(pin),site.name);
    pins.add(pin);
    assert.ok(site.lon>west && site.lon<east && site.lat>south && site.lat<north,site.name);
    assert.ok(site.name && site.address && site.approach && site.character && site.access && site.area);
    assert.equal(new URL(site.source).protocol,'https:');
    assert.equal(new URL(site.locationSource).protocol,'https:');
    assert.ok(Number.isSafeInteger(site.holes) && site.holes>0);
  }
});

test('municipal courses with multiple layouts share one facility pin and regional locations remain distinct', () => {
  const courses=new Map(sanDiegoGolf.map(site=>[site.id,site]));
  assert.equal(courses.get('torrey-pines-golf-course').holes,36);
  assert.equal(courses.get('balboa-park-golf-course').holes,27);
  for(const id of ['mission-bay','coronado','chula-vista','mission-trails'])
    assert.equal(courses.get(id+'-golf-course').holes,18);
  const bayCourse=courses.get('mission-bay-golf-course');
  const bayClub=sanDiegoWaterfront.find(s=>s.id==='mission-bay-yacht-club');
  assert.ok(bayCourse.lon>bayClub.lon && bayCourse.lat>bayClub.lat);
  assert.ok(courses.get('coronado-golf-course').lat>courses.get('chula-vista-golf-course').lat);
  assert.ok(courses.get('mission-trails-golf-course').lon>courses.get('balboa-park-golf-course').lon);
});
