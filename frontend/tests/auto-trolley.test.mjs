import assert from 'node:assert/strict';
import test from 'node:test';
import { emptyLayout, layoutJSON, parseLayoutText } from '../src/worldBuilder/document/layoutDocument.ts';
import { terrainPatch } from '../src/worldBuilder/document/terrainGrid.ts';
import { autoTrolley, roadSurvey } from '../src/worldBuilder/generation/autoRoad.ts';
import { excavateRoute, colliderBox } from '../src/worldBuilder/generation/excavation.ts';
import { buildDrivingMap } from '../src/navigation/lanes/drivingLanes.ts';
import { landSurvey } from '../src/worldBuilder/generation/landSurvey.ts';

const blank=()=>({...emptyLayout('test'),base:'replace',repeat:false,ground:false});
const terrain=stations=>terrainPatch('terrain','Hills',stations.map(([z,y])=>
  [-130,-50,-20,-10,0,10,20,50,130].map(x=>[x,y,z])),'#778456');
function check(route) {
  const {objects}=parseLayoutText(layoutJSON(route.doc));
  const {lanes}=buildDrivingMap(objects);
  const ids=route.clearance.map(o=>o.id.replace(/-clearance$/,'-floor'));
  for(const order of [ids,ids.toReversed()]) {
    assert.ok(lanes.filter(l=>l.road===order[0]).some(first=>{
      let current=first;
      for(const id of order.slice(1)) {
        current=current.next.map(i=>lanes[i]).find(l=>l.road===id && l.mode==='trolley');
        if(!current) return false;
      }
      return true;
    }));
  }
  assert.ok(route.peak<=6.00001);
  assert.equal(objects.filter(o=>o.piece==='trolley-rail').length,2*objects.filter(o=>o.piece==='trolley-track').length);
  return objects;
}

test('trolley fits ridge and valley in both directions and retains the terrain cap',()=>{
  const doc={...blank(),objects:[terrain([[-12,8],[24,8],[44,-12],[78,-12],[96,8],[120,8],[144,28],[168,31],[192,28],[216,8],[252,8]])]};
  const original=layoutJSON(doc);
  for(const [a,b] of [[0,240],[240,0]]) {
    const route=autoTrolley(doc,[0,a],[0,b],0);
    const objects=check(route);
    const kinds=['Road','Viaduct','Road','Tunnel','Road'];
    assert.deepEqual(route.sections.map(s=>s.kind),a?kinds.reverse():kinds);
    assert.ok(landSurvey(objects)(0,168)>20);
    for(const piece of ['bridge-pier','bridge-girder','excavated-tunnel-roof','pass-light','tunnel-lining'])
      assert.ok(objects.some(o=>o.piece===piece),piece);
    assert.ok(!objects.some(o=>o.piece==='excavated-road'));
  }
  assert.equal(layoutJSON(doc),original);
});

test('trolley crosses a street on a viaduct and keeps its piers off the road',()=>{
  const doc=excavateRoute({...blank(),ground:true},{kind:'road',points:[[-150,0,180],[150,0,180]],width:9,height:7,depth:4,resolution:2,rails:false,waterfall:false}).doc;
  const route=autoTrolley(doc,[0,0],[0,360],0);
  const objects=check(route);
  assert.ok(route.sections.some(s=>s.kind==='Viaduct'));
  assert.ok(route.points.filter(p=>Math.abs(p[2]-180)<=12).every(p=>p[1]>=7));
  const piers=objects.filter(o=>o.piece==='bridge-pier');
  assert.ok(piers.length>=2 && piers.every(o=>Math.abs(o.position[2]-180)>13));
  assert.equal(buildDrivingMap(objects).lanes.filter(l=>l.mode==='road').length,2);
  assert.throws(()=>autoTrolley(doc,[0,120],[0,240],0),/6%/);
});

test('extension snaps to the open trolley socket and preserves the grade limit',()=>{
  const route=autoTrolley({...blank(),ground:true},[0,0],[0,120],0);
  const next=autoTrolley(route.doc,[1,121],[30,260],0);
  assert.deepEqual(next.points[0],route.points.at(-1));
  const graph=buildDrivingMap(check(next));
  assert.equal(roadSurvey(graph,'trolley').sockets.length,2);
  assert.equal(roadSurvey(graph).sockets.length,0);
  const steep={...blank(),objects:[terrain([[-10,0],[0,0],[120,18],[150,18]])]};
  assert.throws(()=>autoTrolley(steep,[0,0],[0,120],0),/6%/);
  const rock=colliderBox('hill','mountain-segment-broad',[0,-1,72],[200,25,48]);
  const tunnel=autoTrolley({...blank(),ground:true,objects:[rock]},[0,0],[0,144],0);
  assert.ok(check(tunnel).some(o=>o.piece==='excavated-tunnel-roof'));
});

test('a channel receives a clear bridge and locked terrain stays untouched',()=>{
  const water=colliderBox('canal','excavated-water',[0,-2,72],[300,2,32],'#224466',0,false);
  const route=autoTrolley({...blank(),ground:true,objects:[water]},[0,0],[0,144],8);
  assert.deepEqual(route.sections.map(s=>s.kind),['Road','Bridge','Road']);
  const objects=check(route);
  assert.ok(objects.some(o=>o.piece==='bridge-girder'));
  assert.ok(!objects.some(o=>o.piece==='bridge-pier'));
  const ridge=terrain([[-10,0],[0,0],[50,20],[90,20],[144,0],[160,0]]);
  assert.throws(()=>autoTrolley({...blank(),objects:[{...ridge,locked:true}]},[0,0],[0,144],0),/locked/);
});
