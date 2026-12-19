import assert from 'node:assert/strict';
import test from 'node:test';
import {execFileSync} from 'node:child_process';
import {atRevision,resolveCoronado} from './coronado-sector-connections.mjs';

const candidate='e6d1551542d539bbd05ad2a8afd8a86578916ca0';
const integrated='16cbe9ca503392f5c0fda531d6a8c12732e41a24';
test('both directed boundary crossings and the village exit survive graph renumbering',()=>{
  const old=atRevision(candidate), current=atRevision(integrated);
  assert.notEqual(old.navSha256,current.navSha256);
  assert.deepEqual(old.owners,current.owners);
  const withoutIndices = ({indices,...record}) => record;
  assert.deepEqual(old.records.map(withoutIndices),current.records.map(withoutIndices));
  assert.deepEqual(current.records.map(r=>r.cells),[
    [[-1,0],[0,0]],[[0,0],[-1,0]],[[-1,0],[-1,0]],
  ]);
  assert.deepEqual(old.records.at(-1).indices,[4600,4602]);
  assert.deepEqual(current.records.at(-1).indices,[4414,4416]);
});

test('height changes alter connection identity and coincident disconnected junctions fail',()=>{
  const read=path=>JSON.parse(execFileSync('git',['show',integrated+':avenlab-server/src/assets/'+path],{maxBuffer:64*1024*1024}));
  const nav=read('navigation/binational_practice.json'), layout=read('blocks/binational_practice_colliders.json').authored_layout;
  const original=resolveCoronado(nav,layout).records.at(-1);
  const next=nav.lanes[original.indices[1]];
  next.start.y+=4;
  assert.notEqual(resolveCoronado(nav,layout).records.at(-1).id,original.id);
  next.from=nav.junctions.push({...nav.junctions[next.from]})-1;
  assert.throws(()=>resolveCoronado(nav,layout),/disconnected junction/);
});
