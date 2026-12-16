import assert from 'node:assert/strict';
import test from 'node:test';
import {uncoveredArea,segmentPolygonDistance,obstacleFootprints,screenSweep,sweptBoxes,stock,returnClearance}
  from '../../scripts/i5-sr905-return-clearance.mjs';

const rect=(x,z,w,d)=>[[x,z],[x+w,z],[x+w,z+d],[x,z+d]];
const faces=p=>[[p[0],p[1],p[2]],[p[0],p[2],p[3]]];
const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-8,`${a} != ${b}`);

test('union coverage rejects an interior pavement hole even when all corners are supported',()=>{
  const body=rect(0,0,4,4);
  const frame=[rect(0,0,4,1),rect(0,3,4,1),rect(0,1,1,2),rect(3,1,1,2)].flatMap(faces);
  close(uncoveredArea(body,frame),4);
  close(uncoveredArea(body,[...frame,...frame]),4); // duplicate overlapping pavement cannot hide the hole
  close(uncoveredArea(body,[...frame,...faces(rect(1,1,2,2))]),0);
});

test('finite adjacent lane distance detects crossing, containment, endpoint touch and separation',()=>{
  const body=rect(0,0,4,4);
  close(segmentPolygonDistance([-1,2],[5,2],body),0);
  close(segmentPolygonDistance([1,1],[2,2],body),0);
  close(segmentPolygonDistance([4,4],[5,5],body),0);
  close(segmentPolygonDistance([5,0],[5,4],body),1);
  close(segmentPolygonDistance([5,5],[6,6],body),Math.sqrt(2));
});

test('guardrail inside a chassis footprint blocks the screen; rotated compound parts are transformed',()=>{
  const body=rect(-2,-2,4,4), road=faces(rect(-5,-5,10,10));
  const sweep={boxes:[{stationM:3,polygon:body}],padM:0,peakSteerRad:0,withinLock:true};
  const barrier={id:'test-guardrail',solid:true,position:[0,5,0],size:[2,1,4],yaw:90,
    parts:[{position:[.5,0,0],size:[.1,1,.1]}]};
  const obstacle=obstacleFootprints([barrier])[0];
  assert.deepEqual(obstacle.bounds.map(v=>Math.round(v*10)/10),[-.2,-1.1,.2,-.9]);
  const passed=screenSweep(sweep,road,road,[],[]);
  assert.equal(passed.passed,true);
  const blocked=screenSweep(sweep,road,road,[],[obstacle]);
  assert.equal(blocked.passed,false);
  assert.deepEqual(blocked.obstacleHits,[{placementId:'test-guardrail',firstStationM:3,part:0}]);
  const far={...barrier,position:[30,5,0]};
  assert.equal(screenSweep(sweep,road,road,[],obstacleFootprints([far])).passed,true);
  const occupied=screenSweep(sweep,road,road,[{laneIndex:1,start:[2.1,-3],end:[2.1,3],halfWidth:.2}],[]);
  assert.equal(occupied.adjacentClear,false);
  assert.equal(occupied.passed,false);
});

test('continuous envelope has positive intersample padding and rejects invalid inputs',()=>{
  const path=[[0,0],[10,0],[20,1]], v=stock[0];
  const coarse=sweptBoxes(path,v,.1),fine=sweptBoxes(path,v,.05);
  assert.ok(coarse.padM>fine.padM&&fine.padM>0);
  assert.ok(fine.boxes.length>coarse.boxes.length);
  assert.ok(fine.withinLock);
  assert.throws(()=>sweptBoxes(path,v,0));
  assert.throws(()=>sweptBoxes([[0,0],[0,0]],v));
});

test('pinned 4291 to 3608 stock chassis clearance stays inactive and passes two resolutions',()=>{
  const result=returnClearance();
  const repeat=returnClearance(result.revision,.025);
  assert.equal(result.geometrySha256,'8a56bd242a752c4e47b23edeba8fa4028e5e348f7a463d9081d1d6f75a8a0556');
  assert.equal(result.collisionSha256,'ec81d17908accd9ccf56df6a720e99a3bac859c644fee07b1b5e6701b4ef03a8');
  assert.equal(result.navigationSha256,'50ec75570777a55dc2c741e97ef5d7fb1c8eaf2021fc26f313ef36e433b0fd32');
  assert.deepEqual(result.sourceAdjacency,[4291,3608]);
  assert.equal(result.obstaclesScreened,3350);
  for(const run of [result,repeat]){
    assert.equal(run.status,'offline-clearance-pass-native-held');
    assert.equal(run.activation,'inactive');
    assert.deepEqual(run.vehicles.map(v=>v.id),['brz','sierra']);
    for(const vehicle of run.vehicles){
      assert.equal(vehicle.passed,true);
      assert.equal(vehicle.worstSupport.areaM2,0);
      assert.equal(vehicle.worstLane.areaM2,0);
      assert.deepEqual(vehicle.obstacleHits,[]);
      assert.deepEqual(vehicle.clearances.map(c=>c.laneIndex),[3607,4290]);
      assert.ok(vehicle.clearances[0].minClearanceM>.49);
      assert.ok(vehicle.clearances[1].minClearanceM>1.50);
      assert.ok(vehicle.peakSteerDeg<16);
    }
  }
  assert.ok(repeat.vehicles[0].poses>result.vehicles[0].poses);
  assert.throws(()=>returnClearance('0'.repeat(40)),/pinned/);
});
