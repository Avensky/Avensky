import assert from 'node:assert/strict';
import test from 'node:test';
import sealed from '../src/worldBuilder/generation/southBayCorridors.json' with {type:'json'};
import {applyHStreetCrossing} from '../src/worldBuilder/generation/southBayHStreet.mjs';
import {applyEStreetBraid} from '../src/worldBuilder/generation/southBayEStreet.mjs';
import {applyJStreetCrossing} from '../src/worldBuilder/generation/southBayJStreet.mjs';

const base=applyEStreetBraid(applyHStreetCrossing(sealed)), result=applyJStreetCrossing(base);
const roads=new Map(result.roads.map(road=>[road.id,road]));
const baseline=new Map(base.roads.map(road=>[road.id,road]));
const changed=new Set(['ramp-h-i5-on-s','ramp-h-i5-off-n','i5-south-4','i5-north-2']);
const added=['j-street','j-street-west','j-street-east','street-3-east-of-j-local'];
const xy=row=>[row[0],row[2],...row.slice(3)];

test('J preserves the reviewed H/E geometry outside its four graded roads and local H split',()=>{
  const snapshot=JSON.stringify(base);
  const output=applyJStreetCrossing(base);
  assert.equal(JSON.stringify(base),snapshot);
  assert.equal(applyJStreetCrossing(output),output);
  assert.deepEqual([...roads.keys()].filter(id=>!baseline.has(id)).sort(),[...added].sort());
  assert.deepEqual(new Set(result.jStreetProfile.map(receipt=>receipt.roadId)),changed);
  for(const road of base.roads){
    const next=roads.get(road.id);
    if(road.id==='street-3')continue;
    if(!changed.has(road.id)) {assert.deepEqual(next,road);continue;}
    assert.equal(next.rows.length,road.rows.length);
    assert.deepEqual(next.rows.map(xy),road.rows.map(xy));
    assert.deepEqual(next.points,next.rows.slice(1,-1).map(row=>row.slice(0,3)));
    const receipt=result.jStreetProfile.find(row=>row.roadId===road.id);
    const changedRows=road.rows.flatMap((row,i)=>Math.abs(row[1]-next.rows[i][1])>1e-8?[i]:[]);
    assert.deepEqual(changedRows,receipt.changedRows);
    for(const index of [0,1,road.rows.length-2,road.rows.length-1]) assert.deepEqual(next.rows[index],road.rows[index]);
  }
  const tie=result.jStreetLocalTie, host=baseline.get(tie.roadId),head=roads.get(tie.roadId),tail=roads.get(tie.tailId);
  const joined=[...head.rows.slice(1,-1),...tail.rows.slice(2,-1)];
  assert.deepEqual(joined.map(row=>row.slice(0,1).concat(row.slice(2,5),row.slice(6))),
    host.rows.slice(1,-1).map(row=>row.slice(0,1).concat(row.slice(2,5),row.slice(6))));
  for(const [i,row] of joined.entries()) if(Math.abs(host.rows[i+1][5]-tie.station)>=29) assert.equal(row[1],host.rows[i+1][1]);
  assert.deepEqual(head.rows.at(-2).slice(0,3),tail.rows[1].slice(0,3));
  assert.equal(head.to,'h-street:j-local');assert.equal(tail.from,head.to);
});

test('the J overlay maintains declared edge continuity and bounded driving grades',()=>{
  const edgeMap=new Map(result.edges.map(e=>[e.id,e]));
  const connections=new Set(result.connections.map(c=>c.fromEdge+'\n'+c.toEdge));
  const routes=new Map(result.routes.map(r=>[r.id,r]));
  for(const original of base.routes){
    const route=routes.get(original.id);
    assert.equal(route.from,original.from);assert.equal(route.to,original.to);
    assert.deepEqual(route.edgeIds,original.edgeIds.flatMap(id=>id==='street-3:forward'
      ?[id,'street-3-east-of-j-local:forward']:id==='street-3:reverse'?['street-3-east-of-j-local:reverse',id]:[id]));
  }
  for(const route of result.routes){
    assert.deepEqual(route.roadIds,route.edgeIds.map(id=>edgeMap.get(id).roadId));
    for(let i=1;i<route.edgeIds.length;i++){
      const a=edgeMap.get(route.edgeIds[i-1]),b=edgeMap.get(route.edgeIds[i]);
      assert.equal(a.to,b.from,route.id);
      assert.ok(connections.has(a.id+'\n'+b.id),route.id);
    }
  }
  for(const id of [...changed,...added,'street-3']){
    const r=roads.get(id),limit=r.kind==='street'?.12:.08;
    for(let i=1;i<r.rows.length;i++){
      const a=r.rows[i-1],b=r.rows[i];
      assert.ok(Math.abs(a[1]-b[1])<=limit*Math.hypot(a[0]-b[0],a[2]-b[2])+1e-6,id);
    }
  }
  assert.deepEqual(result.supports.slice(0,base.supports.length),base.supports);
  assert.deepEqual(result.nodes.slice(0,base.nodes.length),base.nodes);
});
