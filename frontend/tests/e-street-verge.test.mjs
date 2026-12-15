import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { eStreetVerge } from '../src/worldBuilder/generation/eStreetVerge.mjs';
import { landSurvey } from '../src/worldBuilder/generation/landSurvey.ts';

const map=new URL('../../avenlab-server/src/assets/blocks/binational_practice_colliders.json',import.meta.url);
const {objects}=JSON.parse(readFileSync(map)).authored_layout;
const rampObjects=objects.filter(o=>/^south-bay-ramp-(sr54-e-street|e-street-signal)-/.test(o.id));
const pavement=landSurvey(rampObjects);
const parts=eStreetVerge(objects);
const pick=part=>parts.filter(p=>p.part===part);

test('Exit 8B follows loaded ramps and shares the existing parapets',()=>{
  assert.deepEqual(eStreetVerge([]),[]);
  assert.deepEqual(eStreetVerge(objects),parts);
  assert.equal(pick('parapet').length,0);
  assert.ok(eStreetVerge(objects,{includeBase:true}).some(p=>p.part==='parapet'));
  assert.ok(pick('chain-link').length>100);
  assert.equal(pick('chevron').length,3);
  assert.equal(pick('curve-warning').length,4);
  for(const p of parts){
    assert.equal(p.group,'e-street');
    assert.ok([0,1,2].includes(p.detail));
    for(const q of p.points??[p.position])assert.ok(q.every(Number.isFinite));
  }
  for(const p of [...pick('marker-post'),...pick('signal-mast'),...pick('fence-post')]){
    const [x,y,z]=p.position,deck=pavement(x,z);
    assert.ok(Number.isFinite(deck),'No deck under '+p.part);
    assert.ok(Math.abs(y-p.size[1]/2-deck-(p.part==='fence-post'?.98:0))<.07);
  }
});

test('one overhead pair faces the approaching lanes and clears their driving envelope',()=>{
  assert.equal(pick('signal-head').length,2);
  assert.equal(pick('signal-frame').length,2);
  assert.equal(pick('signal-mast').length,1);
  for(const p of [...pick('signal-head'),...pick('signal-frame')]){
    const [x,y,z]=p.position;
    assert.ok(y-p.size[1]/2-pavement(x,z)>5.4);
  }
  const partial=rampObjects.flatMap(o=>eStreetVerge([o]));
  assert.equal(partial.filter(p=>p.part==='signal-head').length,2);
  assert.equal(partial.filter(p=>p.part==='fence-post').length,pick('fence-post').length);
});
