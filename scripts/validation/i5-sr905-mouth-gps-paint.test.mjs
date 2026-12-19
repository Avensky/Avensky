import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import test from 'node:test';
import { makeWorld } from '../../frontend/tests/fixtures/threeCityCollisionWorld.mjs';

const requireFrontend = createRequire(new URL('../../frontend/package.json', import.meta.url));
const RAPIER = requireFrontend('@dimforge/rapier3d-compat');
const root = fileURLToPath(new URL('../../', import.meta.url));
const main = 'f786ff72879b2acc134aae3755ae703cfd0e4f34';
const road = 'f311e2ca52ea68859198413a12b00d5a5b322749';
const collisionSha256 = 'afc3e18097244f75dbf90321e779c2a8224b108245af4cbc4e6aa9a1af5bf8a9';
const navigationSha256 = '361d9424ddedd0cefd751174e4da857a7dc44049a6857aa694e585ee6a32c99f';
const candidateSha256 = '09c56630774320a0aaeaee809fdc0ecb1e0ecf05619e0a7b4fc32d20e071c7aa';
const mapPath = 'avenlab-server/src/assets/blocks/binational_practice_colliders.json';
const navigationPath = 'avenlab-server/src/assets/navigation/binational_practice.json';
const ids = ['bi-i5-905-ramp-0', 'bi-sr905-west-0', 'bi-sr905-0'];
const laneIndices = [4290, 4291, 4156, 4157, 4158, 4159];
const digest = bytes => createHash('sha256').update(bytes).digest('hex');
const git = (...args) => execFileSync('git', args, {cwd:root, maxBuffer:64*1024*1024});

function materializeInputs(t) {
  for (const revision of [main,road]) assert.equal(git('cat-file','-t',revision).toString().trim(),'commit');
  const scratch = mkdtempSync(join(tmpdir(),'avensky-i5-sr905-mouth-'));
  const mainRoot = join(scratch,'main'), roadRoot = join(scratch,'road');
  mkdirSync(mainRoot); mkdirSync(roadRoot);
  t.after(()=>rmSync(scratch,{recursive:true,force:true}));
  const mainArchive = git('archive',main,'--','frontend/src/worldBuilder/scene','frontend/src/worldBuilder/roads',
    'frontend/src/worldBuilder/generation','frontend/src/worldBuilder/document','frontend/package.json');
  execFileSync('tar',['-xf','-','-C',mainRoot],{input:mainArchive});
  const roadArchive = git('archive',road,'--','frontend/scripts/i5-sr905-receiver-fit.mjs',
    'frontend/scripts/i5-sr905-support-footprint.mjs','frontend/src/worldBuilder/document',
    'frontend/tests/fixtures/i5-sr905-road-release.json');
  execFileSync('tar',['-xf','-','-C',roadRoot],{input:roadArchive});
  const output = execFileSync(process.execPath,[join(roadRoot,'frontend/scripts/i5-sr905-receiver-fit.mjs'),main],
    {cwd:root,maxBuffer:32*1024*1024});
  return {candidate:JSON.parse(output),mainRoot};
}

function worldRows(object) {
  assert.equal(object.yaw,0);
  assert.equal(object.terrain.columns,2);
  const points = object.terrain.points.map(point => point.map((value,axis)=>
    object.position[axis]+value*object.size[axis]));
  const rows=[];
  for(let i=0;i<points.length;i+=2)rows.push(points.slice(i,i+2));
  return rows;
}

const station = ([left,right],fraction) => left.map((value,axis)=>value+fraction*(right[axis]-value));
function grade(from,to) {
  const run=Math.hypot(to[0]-from[0],to[2]-from[2]);
  assert.ok(run>0,'coincident plan stations');
  return 100*(to[1]-from[1])/run;
}

function measureProfile(source,fitted) {
  const [approach,westEnd]=worldRows(source[1]).slice(-2);
  const [oldStart,oldNext]=worldRows(source[2]);
  const [eastStart,departure]=worldRows(fitted[2]);
  return [0,.5,1].map(fraction=>{
    const at=row=>station(row,fraction);
    const gap=(a,b)=>Math.hypot(...at(a).map((value,axis)=>value-at(b)[axis]));
    return {fraction,oldGapM:gap(westEnd,oldStart),joinedGapM:gap(westEnd,eastStart),
      approachPct:grade(at(approach),at(westEnd)),oldDeparturePct:grade(at(oldStart),at(oldNext)),
      departurePct:grade(at(eastStart),at(departure))};
  });
}

function measureGps(objects,navigation) {
  const world=makeWorld({objects});
  const result={samples:0,misses:0,minDeltaM:Infinity,maxDeltaM:-Infinity,meanAbsDeltaM:0,
    owners:{},witness:null};
  try {
    for(const laneIndex of laneIndices) {
      const lane=navigation.lanes[laneIndex];
      for(let i=0;i<=100;i++) {
        const fraction=i/100;
        const point=['x','y','z'].map(axis=>lane.start[axis]+fraction*(lane.end[axis]-lane.start[axis]));
        const ray=new RAPIER.Ray({x:point[0],y:point[1]+3,z:point[2]},{x:0,y:-1,z:0});
        const hit=world.castRay(ray,6,true); result.samples++;
        if(!hit){result.misses++;continue}
        const surfaceY=ray.origin.y-hit.toi, deltaM=surfaceY-point[1], id=hit.collider.parent().userData.id;
        result.minDeltaM=Math.min(result.minDeltaM,deltaM);result.maxDeltaM=Math.max(result.maxDeltaM,deltaM);
        result.meanAbsDeltaM+=Math.abs(deltaM);result.owners[id]=(result.owners[id]??0)+1;
        if(!result.witness||Math.abs(deltaM)>Math.abs(result.witness.deltaM))
          result.witness={laneIndex,station:i,x:point[0],z:point[2],gpsY:point[1],surfaceY,deltaM,id};
      }
    }
    result.meanAbsDeltaM/=result.samples-result.misses;
    return result;
  } finally {world.free()}
}

function comparePaint(before,after) {
  const result={};
  for(const key of ['yellow','white']) {
    assert.equal(after[key].length,before[key].length);
    let changedVertices=0,maximumShiftM=0,witness=null;
    for(let i=0;i<before[key].length;i+=3) {
      const from=before[key].slice(i,i+3),to=after[key].slice(i,i+3);
      const shiftM=Math.hypot(...from.map((value,axis)=>value-to[axis]));
      if(shiftM>1e-9)changedVertices++;
      if(shiftM>maximumShiftM){maximumShiftM=shiftM;witness={from,to}}
    }
    result[key]={vertices:after[key].length/3,changedVertices,maximumShiftM,witness};
  }
  return result;
}

function measurePaint(objects,paint) {
  const world=makeWorld({objects}), result={};
  try {
    for(const key of ['yellow','white']) {
      const values=paint[key], row={triangles:values.length/9,misses:0,minClearanceM:Infinity,
        maxClearanceM:-Infinity,owners:{}};
      for(let i=0;i<values.length;i+=9) {
        const point=[0,1,2].map(axis=>(values[i+axis]+values[i+3+axis]+values[i+6+axis])/3);
        const ray=new RAPIER.Ray({x:point[0],y:point[1]+.05,z:point[2]},{x:0,y:-1,z:0});
        const hit=world.castRay(ray,.2,true);
        if(!hit){row.misses++;continue}
        const surfaceY=ray.origin.y-hit.toi, clearanceM=point[1]-surfaceY, id=hit.collider.parent().userData.id;
        row.minClearanceM=Math.min(row.minClearanceM,clearanceM);
        row.maxClearanceM=Math.max(row.maxClearanceM,clearanceM);row.owners[id]=(row.owners[id]??0)+1;
      }
      result[key]=row;
    }
    return result;
  } finally {world.free()}
}

test('independently retain GPS and derived paint on the fitted SR-905 receiving mouth', async t => {
  const mapBytes=git('show',main+':'+mapPath), navigationBytes=git('show',main+':'+navigationPath);
  assert.equal(digest(mapBytes),collisionSha256);assert.equal(digest(navigationBytes),navigationSha256);
  const map=JSON.parse(mapBytes), navigation=JSON.parse(navigationBytes);
  const source=ids.map(id=>{
    const matches=map.authored_layout.objects.filter(object=>object.id===id);
    assert.equal(matches.length,1);return matches[0];
  });
  assert.deepEqual(laneIndices.map(index=>navigation.lanes[index].road),[
    'bi-i5-905-ramp-0','bi-i5-905-ramp-0','bi-sr905-west-0','bi-sr905-west-0','bi-sr905-0','bi-sr905-0']);
  assert.deepEqual(navigation.lanes[4290].next,[4156,4157,4158,4159]);
  assert.deepEqual(navigation.lanes[4291].next,[3603,3604,3605,3606,3607,3608]);

  const {candidate,mainRoot}=materializeInputs(t);
  assert.equal(candidate.candidateId,'south-bay-i5-sr905-receiver-fit-v1');
  assert.equal(candidate.revision,main);assert.equal(candidate.collisionSha256,collisionSha256);
  assert.equal(candidate.candidateSha256,candidateSha256);
  const replacements=new Map(candidate.replacements.map(object=>[object.id,object]));
  const fitted=source.map(object=>replacements.get(object.id)??object);
  const profile=measureProfile(source,fitted);
  for(const row of profile) {
    assert.ok(row.joinedGapM<1e-8);
    assert.ok(row.approachPct>2&&row.approachPct<3);
    assert.ok(row.departurePct>3&&row.departurePct<4);
  }
  assert.ok(profile[0].oldGapM>2&&profile[0].oldGapM<2.5);
  assert.ok(profile[2].oldGapM>2&&profile[2].oldGapM<2.5);
  assert.ok(profile[0].departurePct-profile[0].oldDeparturePct>.20);
  assert.ok(profile[2].oldDeparturePct-profile[2].departurePct>.16);

  await RAPIER.init();
  const controlGps=measureGps(source,navigation), fittedGps=measureGps(fitted,navigation);
  assert.equal(controlGps.samples,606);assert.equal(fittedGps.samples,606);
  assert.equal(controlGps.misses,0);assert.equal(fittedGps.misses,0);
  assert.deepEqual(Object.keys(fittedGps.owners).sort(),ids.slice().sort(),
    'the directed lane samples must exercise the ramp and both receivers');
  assert.ok(Math.abs(fittedGps.witness.deltaM)>.10&&Math.abs(fittedGps.witness.deltaM)<.103,
    'pin the source-only GPS/surface witness without treating it as native wheel clearance');

  const {cityRoadPaint}=await import(pathToFileURL(join(mainRoot,'frontend/src/worldBuilder/scene/cityRoadPaint.ts')));
  const controlPaint=cityRoadPaint(source), fittedPaint=cityRoadPaint(fitted);
  const paintChanges=comparePaint(controlPaint,fittedPaint),paintSupport=measurePaint(fitted,fittedPaint);
  assert.deepEqual({yellow:paintChanges.yellow.vertices,white:paintChanges.white.vertices},{yellow:216,white:648});
  assert.equal(paintChanges.yellow.changedVertices,42);assert.equal(paintChanges.white.changedVertices,315);
  for(const key of ['yellow','white']) {
    assert.ok(paintChanges[key].maximumShiftM>1,'the mouth fit must move its derived paint');
    assert.equal(paintSupport[key].misses,0,'every paint-triangle centroid needs fitted pavement support');
    assert.ok(paintSupport[key].minClearanceM>.01&&paintSupport[key].maxClearanceM<.03,
      'derived paint must stay just above its physical pavement');
  }
  t.diagnostic(JSON.stringify({main,road,candidate:candidate.candidateId,candidateSha256,profile,
    gps:{control:controlGps,fitted:fittedGps},paint:{changes:paintChanges,support:paintSupport}}));
});
