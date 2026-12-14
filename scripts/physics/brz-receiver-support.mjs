// Stationary wheel-support queries in the installed-map Rapier test fixture.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const sourceRevision = 'f786ff72879b2acc134aae3755ae703cfd0e4f34';
const candidateDigest = '09c56630774320a0aaeaee809fdc0ecb1e0ecf05619e0a7b4fc32d20e071c7aa';
const hash = data => createHash('sha256').update(data).digest('hex');

export function substituteCandidate(objects, receipt) {
  assert.equal(receipt.revision,sourceRevision);
  assert.equal(receipt.candidateId,'south-bay-i5-sr905-receiver-fit-v1');
  assert.equal(hash(JSON.stringify(receipt.replacements)),candidateDigest);
  const remaining = new Map(receipt.replacements.map(o=>[o.id,o]));
  const seen = new Set();
  const result = objects.map(object => {
    assert.ok(!seen.has(object.id),'duplicate placement ID');
    seen.add(object.id);
    if (!remaining.has(object.id)) return object;
    const replacement = remaining.get(object.id);
    remaining.delete(object.id);
    return replacement;
  });
  assert.equal(remaining.size,0,'missing replacement target');
  return result;
}

export function supported(hit, roadY) {
  return Boolean(hit && hit.toi > .01 && hit.normalY > .7 && Math.abs(hit.y-roadY) < .8);
}

// Upright base BRZ at nominal sag. Pinned vehicle_setup.rs and the
// wheel-mount equilibrium in vehicle_state.rs define this synthetic pose.
export function chassisProbe(R, heading) {
  const shape = new R.Cuboid(.89, .35, 2.12);
  const rotation = {x:0, y:Math.sin(heading/2), z:0, w:Math.cos(heading/2)};
  const bodyHeight = .33 - (-.33) + .18 + .12 - .065;
  return (world, x, roadY, z) => {
    const hit = world.castShape({x, y:roadY+bodyHeight, z}, rotation, {x:0,y:-1,z:0},
      shape, 2, true, undefined, undefined, undefined, undefined, c => c.parent().isFixed());
    if (!hit) return null;
    return {clearanceM:hit.toi, owner:hit.collider.parent().userData.id};
  };
}

function probe(world,R,start,end) {
  const length = Math.hypot(end.x-start.x,end.z-start.z);
  const dx = (end.x-start.x)/length, dz = (end.z-start.z)/length;
  const intervals = Math.ceil(length/.1);
  let supportedPoses = 0, peakAxleHeightDifferenceM = null;
  const chassis = chassisProbe(R, Math.atan2(dx,dz));
  let chassisSamples = 0, minimumChassis = null;
  const wheels = [['frontMinusX',-.84,1.38],['frontPlusX',.84,1.38],['rearMinusX',-.89,-1.22],['rearPlusX',.89,-1.22]];
  const owners = Object.fromEntries(wheels.map(([name])=>[name,{}]));
  const cast = (x,y,z) => {
    const ray = new R.Ray({x,y,z},{x:0,y:-1,z:0});
    const hit = world.castRayAndGetNormal(ray,6,true,undefined,undefined,undefined,undefined,c => c.parent().isFixed());
    return hit && {id:hit.collider.parent().userData.id,y:y-hit.toi,toi:hit.toi,normalY:hit.normal.y};
  };
  for (let i=0;i<=intervals;i++) {
    const t = i/intervals;
    const x=start.x+t*(end.x-start.x), z=start.z+t*(end.z-start.z);
    // Upright synthetic poses. Use a common ray origin above the GPS chord.
    const rayY=start.y+t*(end.y-start.y)+2;
    const center=cast(x,rayY,z);
    const hits = [];
    // Local +Z forward. Dimensions from the pinned server's stock BRZ config.
    for (const [wheel,offset,axle] of wheels) {
      const hit=cast(x+axle*dx+offset*dz,rayY,z+axle*dz-offset*dx);
      hits.push(hit);
      const id=hit?.id ?? 'missing';
      owners[wheel][id]=(owners[wheel][id] ?? 0)+1;
    }
    if (center && hits.every(hit=>supported(hit,center.y))) {
      supportedPoses++;
      const hit = chassis(world,x,center.y,z);
      if (hit) {
        chassisSamples++;
        if (!minimumChassis || hit.clearanceM < minimumChassis.clearanceM)
          minimumChassis = {...hit,x,z};
      }
      peakAxleHeightDifferenceM=Math.max(peakAxleHeightDifferenceM ?? 0,
        Math.abs(hits[0].y-hits[1].y),Math.abs(hits[2].y-hits[3].y));
    }
  }
  return {lengthM:length,poses:intervals+1,supportedPoses,chassisSamples,minimumChassis,peakAxleHeightDifferenceM,owners};
}

export async function compareSupport(sourceRoot, receipt) {
  const git = (...args)=>execFileSync('git',['-C',sourceRoot,...args],{encoding:'utf8'}).trim();
  assert.equal(git('rev-parse','HEAD'),sourceRevision);
  assert.equal(git('diff','--name-only','HEAD','--','frontend','avenlab-server/src/assets/models'),'');
  const assets = resolve(sourceRoot,'avenlab-server/src/assets');
  const load = (path,digest) => {
    const bytes=readFileSync(resolve(assets,path));
    assert.equal(hash(bytes),digest);
    return JSON.parse(bytes);
  };
  const map=load('blocks/binational_practice_colliders.json','afc3e18097244f75dbf90321e779c2a8224b108245af4cbc4e6aa9a1af5bf8a9');
  const nav=load('navigation/binational_practice.json','361d9424ddedd0cefd751174e4da857a7dc44049a6857aa694e585ee6a32c99f');
  const ramp=nav.lanes[4290], east=nav.lanes[4158];
  assert.ok(ramp.next.includes(4158) && ramp.road==='bi-i5-905-ramp-0' && east.road==='bi-sr905-0');
  const require=createRequire(resolve(sourceRoot,'frontend/package.json'));
  const R=require('@dimforge/rapier3d-compat');
  await R.init();
  assert.equal(R.version(),'0.12.0');
  const {makeWorld}=await import(pathToFileURL(resolve(sourceRoot,'frontend/tests/fixtures/threeCityCollisionWorld.mjs')).href);
  const objects=map.authored_layout.objects;
  const results={};
  for (const [name,placements] of [['control',objects],['candidate',substituteCandidate(objects,receipt)]]) {
    const world=makeWorld({objects:placements});
    try {
      results[name]={bodies:world.bodies.len(),colliders:world.colliders.len(),
        forward:probe(world,R,ramp.end,east.start),reverseFacing:probe(world,R,east.start,ramp.end)};
    } finally {world.free();}
  }
  return {sourceRevision,candidateDigest,lanes:[4290,4158],...results};
}

if (import.meta.main) {
  assert.equal(process.argv.length,4,'expected clean main checkout and candidate JSON');
  const report=await compareSupport(resolve(process.argv[2]),JSON.parse(readFileSync(process.argv[3])));
  console.log(JSON.stringify(report,null,2));
  for (const variant of [report.control,report.candidate]) {
    for (const pose of [variant.forward,variant.reverseFacing]) {
      if (pose.supportedPoses !== pose.poses || pose.chassisSamples !== pose.poses ||
          !(pose.minimumChassis?.clearanceM > 0)) process.exitCode=1;
    }
  }
}
