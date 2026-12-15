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

// At the nominal upright body height the stock BRZ can extend another
// 65 mm (its static sag) before the tire bottom reaches full droop.
export function droopMarginM(wheelSurfaceY, centerSurfaceY) {
  return .065 + (wheelSurfaceY - centerSurfaceY);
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

function probe(world,R,start,end,recordFailure = false,witnessIndex) {
  const length = Math.hypot(end.x-start.x,end.z-start.z);
  const dx = (end.x-start.x)/length, dz = (end.z-start.z)/length;
  const intervals = Math.ceil(length/.1);
  let supportedPoses = 0, peakAxleHeightDifferenceM = null;
  const chassis = chassisProbe(R, Math.atan2(dx,dz));
  let chassisSamples = 0, minimumChassis = null;
  const wheels = [['frontMinusX',-.84,1.38],['frontPlusX',.84,1.38],['rearMinusX',-.89,-1.22],['rearPlusX',.89,-1.22]];
  const owners = Object.fromEntries(wheels.map(([name])=>[name,{}]));
  let minimumDroopMargin = null;
  let posesBeyondDroop = 0;
  let firstFailure, witness;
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
    if (i === witnessIndex) {
      witness = {i,x,z,center,chassis:center && chassis(world,x,center.y,z),
        wheels:Object.fromEntries(wheels.map(([name],j) => {
          const hit = hits[j];
          return [name, {hit, droopMarginM:center && hit ? droopMarginM(hit.y,center.y) : null}];
        }))};
    }
    if (center && hits.every(hit=>supported(hit,center.y))) {
      supportedPoses++;
      const margins = hits.map(hit => droopMarginM(hit.y, center.y));
      if (margins.some(margin => margin < 0)) posesBeyondDroop++;
      for (const [index, marginM] of margins.entries()) {
        if (!minimumDroopMargin || marginM < minimumDroopMargin.marginM) {
          minimumDroopMargin = {marginM, wheel:wheels[index][0], owner:hits[index].id,
            centerOwner:center.id, centerY:center.y, wheelSurfaceY:hits[index].y, x, z,
            ...(recordFailure && {i,wheels:Object.fromEntries(wheels.map(([name],j)=>[name,hits[j]]))})};
        }
      }
      const hit = chassis(world,x,center.y,z);
      if (hit) {
        chassisSamples++;
        if (!minimumChassis || hit.clearanceM < minimumChassis.clearanceM)
          minimumChassis = {...hit,x,z};
      }
      peakAxleHeightDifferenceM=Math.max(peakAxleHeightDifferenceM ?? 0,
        Math.abs(hits[0].y-hits[1].y),Math.abs(hits[2].y-hits[3].y));
    } else if (recordFailure && !firstFailure) {
      firstFailure = {i,x,z,center,wheels:Object.fromEntries(hits.map((hit,j)=>[wheels[j][0],hit]))};
    }
  }
  return {lengthM:length,poses:intervals+1,supportedPoses,chassisSamples,minimumChassis,
    posesBeyondDroop,minimumDroopMargin,peakAxleHeightDifferenceM,owners,...(firstFailure && {firstFailure}),...(witness && {witness})};
}

// One stationary recovery query at the midpoint of the 4290 -> 4158 chord.
// The two synthetic chassis use the stock BRZ dimensions. Keep both handles
// alive throughout so the vacated result also exercises the query index.
export function recoveryOccupancy(world, R, start, end) {
  const x = (start.x + end.x) / 2, z = (start.z + end.z) / 2;
  const yaw = Math.atan2(end.x - start.x, end.z - start.z);
  const rotation = {x:0, y:Math.sin(yaw / 2), z:0, w:Math.cos(yaw / 2)};
  const down = {x:0, y:-1, z:0};
  const originY = (start.y + end.y) / 2 + 2;
  const fixed = collider => collider.parent().isFixed();
  const fixedRay = origin => world.castRayAndGetNormal(new R.Ray(origin, down),
    6, true, undefined, undefined, undefined, undefined, fixed);
  const floor = fixedRay({x, y:originY, z});
  assert.ok(floor, 'missing midpoint road support');
  const roadY = originY - floor.toi;
  const pose = {x, y:roadY + .895, z};
  const shape = new R.Cuboid(.89, .35, 2.12);
  const chassisGroups = 0x00020003;
  const vehicles = [];
  function chassis(id, position) {
    const body = world.createRigidBody(R.RigidBodyDesc.dynamic()
      .setTranslation(position.x, position.y, position.z).setRotation(rotation));
    vehicles.push(body);
    body.userData = {id};
    world.createCollider(R.ColliderDesc.cuboid(.89,.35,2.12).setCollisionGroups(chassisGroups), body);
    return body;
  }
  try {
    const recovering = chassis('recovering-brz', pose);
    const parked = {...pose, x:x + 10};
    const peer = chassis('peer-brz', parked);
    function sample() {
      world.propagateModifiedBodyPositionsToColliders();
      world.updateSceneQueries();
      const obstruction = world.intersectionWithShape(pose, rotation, shape,
        undefined, chassisGroups, undefined, recovering);
      const wheels = [[-.84,1.38],[.84,1.38],[-.89,-1.22],[.89,-1.22]].map(([side, axle]) => {
        const origin = {x:x + axle*Math.sin(yaw) + side*Math.cos(yaw), y:pose.y + 2,
          z:z + axle*Math.cos(yaw) - side*Math.sin(yaw)};
        const hit = fixedRay(origin);
        return supported(hit && {toi:hit.toi, y:origin.y-hit.toi, normalY:hit.normal.y}, roadY)
          ? hit.collider.parent().userData.id : null;
      });
      return {wheels, obstruction:obstruction?.parent().userData.id ?? null,
        recoveryClear:wheels.every(Boolean) && !obstruction};
    }
    const clear = sample();
    peer.setTranslation(pose, true);
    const occupied = sample();
    peer.setTranslation(parked, true);
    return {pose, clear, occupied, vacated:sample()};
  } finally {
    for (const body of vehicles) world.removeRigidBody(body);
    world.updateSceneQueries();
  }
}

const profileDigest = 'bfdf291f13e739fc34660d3c0f8d4f81560fac94b408ee4b7bb1d32c4ca167e0';
const gradeDigest = 'e70ef8b96be4973935b09df5a9550d85615bb609a9acb8e6fb8233e20908d3e9';

export function incomingRampChord(nav, profile) {
  assert.equal(profile.revision,sourceRevision);
  assert.equal(profile.candidateId,'south-bay-i5-sr905-profiled-navigation-v2');
  assert.equal(profile.collisionReplacementsSha256,candidateDigest);
  assert.equal(profile.navigationOverlaySha256,profileDigest);
  assert.equal(hash(JSON.stringify(profile.overlay)),profileDigest);
  const feeder=nav.lanes[3600], ramp=nav.lanes[4290];
  assert.ok(feeder.next.includes(4290) && ramp.road==='bi-i5-905-ramp-0');
  const fitted=profile.overlay.replaceLanes.find(row=>row.laneIndex===4290).lane;
  return {lanes:[3600,4290],control:[feeder.end,ramp.start],candidate:[feeder.end,fitted.start]};
}

// Start one stock chassis length before the first measured pavement overlap.
// Both variants share the incoming lane's position and orientation here.
export function feederApproach(feeder, grade) {
  assert.equal(grade.revision,sourceRevision);
  assert.equal(grade.navigationOverlaySha256,profileDigest);
  assert.equal(grade.collisionOverlaySha256,candidateDigest);
  assert.deepEqual(grade.movement,[3600,4290]);
  assert.equal(grade.freeway.id,feeder.road);
  const length=Math.hypot(feeder.end.x-feeder.start.x,feeder.end.z-feeder.start.z);
  assert.ok(grade.approachEntries.length>0 && length>0);
  for (const entry of grade.approachEntries) {
    assert.ok(entry.fraction>=0 && entry.fraction<=1);
    for (const [i,key] of ['x','z'].entries()) {
      const expected=feeder.start[key]+entry.fraction*(feeder.end[key]-feeder.start[key]);
      assert.ok(Math.abs(entry.plan[i]-expected)<1e-6,'overlap outside feeder');
    }
  }
  const t=Math.max(0,Math.min(...grade.approachEntries.map(e=>e.fraction))-2*2.12/length);
  const start=Object.fromEntries(['x','y','z'].map(k=>[k,feeder.start[k]+t*(feeder.end[k]-feeder.start[k])]));
  return {lanes:[3600],control:[start,feeder.end],candidate:[start,feeder.end]};
}

const apronDigest = '376058c00e14686d178a3aa2999367928f7dd3c334e8db9da4809d1ba6b6c4bc';
const shoulderDigest = '5926027d9088031c9c8ee9f4080c4f2d20fdf2b88c5ce29476ac3718702fb14c';

export function withTransitionApron(fitted, report, outerShoulder = false) {
  assert.equal(report.revision, sourceRevision);
  assert.equal(report.collisionOverlaySha256, candidateDigest);
  assert.equal(report.navigationOverlaySha256, profileDigest);
  assert.equal(hash(JSON.stringify(report.apron)), outerShoulder ? shoulderDigest : apronDigest, 'unexpected transition apron');
  assert.ok(!fitted.some(o => o.id === report.apron.id), 'duplicate transition apron');
  return [...fitted, report.apron];
}

// Start a chassis length before the actual upstream edge, including the wheel
// overhang on entry. Intersect each GPS trace with the same serialized edge.
export function apronApproach(lane, apron) {
  const [a,b] = apron.terrain.points.slice(0,2).map(p =>
    p.map((value,i) => apron.position[i] + value * apron.size[i]));
  const dx = lane.end.x - lane.start.x, dz = lane.end.z - lane.start.z;
  const side = p => (b[0]-a[0])*(p.z-a[2]) - (b[2]-a[2])*(p.x-a[0]);
  const before = side(lane.start), after = side(lane.end);
  assert.ok(before * after < 0, 'apron edge must cross the lane');
  const entry = before / (before - after);
  const x = lane.start.x + entry * dx, z = lane.start.z + entry * dz;
  assert.ok((x-a[0])*(x-b[0]) + (z-a[2])*(z-b[2]) <= 0, 'outside apron width');
  const t = entry - 4.24 / Math.hypot(dx,dz);
  assert.ok(t >= 0);
  return {x:lane.start.x+t*dx, y:lane.start.y+t*(lane.end.y-lane.start.y), z:lane.start.z+t*dz};
}

// Preserve the center of every authored cross-section, including oblique ends.
// Its endpoints do not imply a GPS connection or a safe turn onto the strip.
export function stripMidline(strip) {
  assert.equal(strip.yaw,0);
  assert.equal(strip.terrain.columns,2);
  const count = strip.terrain.points.length;
  assert.ok(count >= 4 && count % 2 === 0);
  return Array.from({length:count/2},(_,i)=>2*i).map(row=>Object.fromEntries(['x','y','z'].map((key,i)=>[key,
    strip.position[i]+strip.size[i]*(strip.terrain.points[row][i]+strip.terrain.points[row+1][i])/2])));
}

const taperId = 'south-bay-i5-sr905-outer-lane-taper-v1';
const taperDigest = '31af69d625251c934f320f2ab11403d7eccfe51ef4aae26fef6eaff85e282788';

export function withExitTaper(fitted, report) {
  assert.equal(report.revision,sourceRevision);
  assert.equal(report.fixtureId,taperId);
  assert.deepEqual(report.sourceAdjacency,[3602,4290]);
  assert.equal(hash(JSON.stringify(report.patch)),taperDigest,'unexpected exit taper');
  assert.ok(!fitted.some(o=>o.id===report.patch.id),'duplicate exit taper');
  return [...fitted,report.patch];
}

export async function loadProbeInputs(sourceRoot) {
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
  const require=createRequire(resolve(sourceRoot,'frontend/package.json'));
  const R=require('@dimforge/rapier3d-compat');
  await R.init();
  assert.equal(R.version(),'0.12.0');
  const {makeWorld}=await import(pathToFileURL(resolve(sourceRoot,'frontend/tests/fixtures/threeCityCollisionWorld.mjs')).href);
  return {objects:map.authored_layout.objects,nav,R,makeWorld};
}

const arcDigest = 'd7fcb6e692739e41a82d04df202137c91ea52ca31292b660acd4fcb599779f21';

function arcCenters(arc) {
  return arc.rows.map(([a,b]) => ({
    x:(a[0]+b[0])/2, y:arc.receiverY, z:(a[1]+b[1])/2,
  }));
}

// Pin each road trial and the first failing pose of its predecessor.
const taperTrials = {
  linear: {id:'south-bay-i5-sr905-early-taper-arc-v1',
    digest:'e51e568d35dbcfffb39d1ac722975ceed29edb60006257b5ab8c7e1d5115fb95', chord:3, sample:7},
  fitted: {id:'south-bay-i5-sr905-support-fit-v1',
    digest:'c5d1a917660018819e2b830676f16b90130a6dc4b33b64553d83aa580fcf5fc9', chord:14, sample:6},
};

export function verifyTaperWitness(taper, supportFit) {
  const trial = supportFit ? taperTrials.fitted : taperTrials.linear;
  assert.equal(taper.fixtureId,trial.id,'unexpected taper fixture ID');
  assert.equal(taper.patch.id,trial.id,'unexpected taper placement ID');
  assert.equal(hash(JSON.stringify(taper.patch)),trial.digest,'unexpected early taper geometry');
  return {...trial};
}

export function probeArcChord(world, R, centers, chord, witnessIndex) {
  return probe(world,R,centers[chord],centers[chord+1],true,witnessIndex);
}

function passesRecoveryScreen(p) {
  return p.supportedPoses === p.poses && p.posesBeyondDroop === 0 &&
    p.chassisSamples === p.poses && p.minimumChassis?.clearanceM > 0;
}

export async function compareEarlyTaper(sourceRoot, arc, taper, {supportFit = false} = {}) {
  assert.equal(hash(JSON.stringify(arc)),arcDigest,'unexpected early truck arc');
  assert.equal(taper.revision,sourceRevision);
  assert.deepEqual(taper.sourceAdjacency,arc.sourceAdjacency);
  assert.equal(taper.arcId,arc.fixtureId);
  const trial = verifyTaperWitness(taper, supportFit);
  const {objects, nav, R, makeWorld} = await loadProbeInputs(sourceRoot);
  assert.ok(nav.lanes[3602].next.includes(4290));
  assert.ok(!objects.some(o=>o.id===taper.patch.id),'duplicate early taper');
  const centers = arcCenters(arc);
  const {chord, sample} = trial;
  const result = {sourceRevision,arcDigest,earlyTaperDigest:trial.digest,chord,sample,fixtureId:trial.id};
  for (const [name,placements] of [['installed',objects],['candidate',[...objects,taper.patch]]]) {
    const world = makeWorld({objects:placements});
    try {
      if (name === 'candidate') {
        result.candidateArc = centers.slice(1).map((_,i) =>
          probeArcChord(world,R,centers,i,i === chord ? sample : undefined));
        result[name] = result.candidateArc[chord];
      } else {
        result[name] = probeArcChord(world,R,centers,chord,sample);
      }
      assert.ok(result[name].witness,'missing matched BRZ pose');
    } finally { world.free(); }
  }
  return result;
}

// This road fixture emits world-space triangles outside the installed freeway.
export function addExteriorCollider(world, R, fixture) {
  const vertices = fixture.exterior.flat();
  const origin = vertices[0];
  const local = vertices.flatMap(p => p.map((v,i) => v - origin[i]));
  const body = world.createRigidBody(R.RigidBodyDesc.fixed().setTranslation(...origin));
  body.userData = {id:fixture.fixtureId};
  world.createCollider(R.ColliderDesc.trimesh(Float32Array.from(local),
    Uint32Array.from(vertices.keys())), body);
  world.updateSceneQueries();
}

const exteriorDigests = new Map([
  ['south-bay-i5-sr905-edge-split-v1', '98aa7221e87f204b7ba711bae6eb3d9bc2bf9a4e7f6ae0c37eab3f8296420f60'],
  ['south-bay-i5-sr905-graded-edge-v1', '5e9082f6d8277e9558a68c5892934f3da1e7d36d37427f56a81e4cf3b798146b'],
]);

export function verifyExteriorFixture(fixture) {
  const expected = exteriorDigests.get(fixture.fixtureId);
  assert.ok(expected, 'unknown exterior fixture');
  assert.equal(fixture.exteriorSha256, expected, 'unexpected exterior revision for fixture');
  assert.equal(hash(JSON.stringify(fixture.exterior)), expected, 'unexpected exterior geometry');
}

// Compare only the 91.51 m² disposable footprint. Stacking these faces
// over the installed receivers would leave two competing support surfaces.
export async function partitionWitnesses(arc, graded, partition, approach) {
  assert.equal(hash(JSON.stringify(arc)),arcDigest,'unexpected early arc');
  verifyExteriorFixture(graded);
  assert.equal(graded.fixtureId,'south-bay-i5-sr905-graded-edge-v1');
  assert.equal(partition.fixtureId,'south-bay-i5-sr905-terminal-partition-v1');
  assert.equal(partition.parentExteriorSha256,graded.exteriorSha256);
  if (approach) {
    assert.equal(approach.fixtureId,'south-bay-i5-sr905-terminal-approach-fit-v1');
    assert.equal(approach.parentExteriorSha256,graded.exteriorSha256);
    assert.equal(hash(JSON.stringify(approach.faces)),
      '90bda09dbb4799094fa0ac6b94a65a7a5bb877caf39bfa0af50f072d58731c3f','unexpected fitted faces or owners');
  }
  for (const fixture of approach ? [graded,partition,approach] : [graded,partition]) {
    assert.equal(fixture.revision,sourceRevision);
    assert.equal(fixture.worldId,'binational_practice');
    assert.deepEqual(fixture.sourceAdjacency,arc.sourceAdjacency);
    assert.equal(fixture.collisionSha256,'afc3e18097244f75dbf90321e779c2a8224b108245af4cbc4e6aa9a1af5bf8a9');
  }
  const facesSha256=hash(JSON.stringify(partition.faces));
  assert.equal(facesSha256,'02f77ada604cc1bb0e1320750993873486e9a3156a2339f97d2e5be45a6f0b32','unexpected partition faces or owners');
  function groupFaces(fixture) {
    const byOwner=new Map();
    for (const {owner,vertices} of fixture.faces) {
      if (!byOwner.has(owner)) byOwner.set(owner,[]);
      byOwner.get(owner).push(vertices);
    }
    return byOwner;
  }
  const R=createRequire(new URL('../../frontend/package.json',import.meta.url))('@dimforge/rapier3d-compat');
  await R.init();
  assert.equal(R.version(),'0.12.0');
  const centers=arcCenters(arc);
  function sample(groups) {
    const world=new R.World({x:0,y:0,z:0});
    try {
      for (const [fixtureId,exterior] of groups) addExteriorCollider(world,R,{fixtureId,exterior});
      return [[12,1],[14,6]].map(([chord,i])=>({
        chord,...probeArcChord(world,R,centers,chord,i).witness,
      }));
    } finally { world.free(); }
  }
  return {scope:'stationary upright BRZ, only disposable footprint colliders',
    sourceRevision, arcDigest, facesSha256:approach ? hash(JSON.stringify(approach.faces)) : facesSha256,
    fixtureId:(approach ?? partition).fixtureId,
    controlFixtureId:approach ? partition.fixtureId : graded.fixtureId,
    control:sample(approach ? groupFaces(partition) : [[graded.fixtureId,graded.exterior]]),
    candidate:sample(groupFaces(approach ?? partition))};
}

async function probeEdgeSplit(sourceRoot, arc, fixture) {
  assert.equal(hash(JSON.stringify(arc)), arcDigest);
  assert.equal(fixture.revision, sourceRevision);
  assert.equal(fixture.worldId, 'binational_practice');
  verifyExteriorFixture(fixture);
  assert.equal(fixture.retainedRoadId, 'bi-i5-0-1');
  assert.deepEqual(fixture.sourceAdjacency, arc.sourceAdjacency);
  assert.equal(fixture.parentPatchSha256, taperTrials.fitted.digest);
  const {objects, nav, R, makeWorld} = await loadProbeInputs(sourceRoot);
  assert.ok(nav.lanes[3602].next.includes(4290));
  assert.ok(!objects.some(o => o.id === fixture.fixtureId));
  const world = makeWorld({objects});
  try {
    addExteriorCollider(world, R, fixture);
    const centers = arcCenters(arc);
    const witnesses = new Map([[10, 0], [14, 6]]);
    const candidateArc = centers.slice(1).map((_, i) =>
      probeArcChord(world, R, centers, i, witnesses.get(i)));
    return {sourceRevision, arcDigest, fixtureId:fixture.fixtureId,
      exteriorSha256:fixture.exteriorSha256, candidateArc};
  } finally { world.free(); }
}

export async function probeEarlyArc(sourceRoot, fit, arc) {
  assert.equal(hash(JSON.stringify(arc)), arcDigest, 'unexpected early truck arc');
  const {objects, nav, R, makeWorld} = await loadProbeInputs(sourceRoot);
  assert.ok(nav.lanes[3602].next.includes(4290));
  // The plan-only arc supplies no longitudinal elevation. Use the pinned
  // west receiver endpoint as the height reference for the bounded rays.
  const centers = arcCenters(arc);
  const results = {sourceRevision,arcDigest,candidateDigest,rayOriginY:arc.receiverY+2};
  for (const [name, placements] of [['installed',objects],['fitted',substituteCandidate(objects,fit)]]) {
    const world = makeWorld({objects:placements});
    try {
      results[name] = centers.slice(1).map((end,i) => probe(world,R,centers[i],end,true));
    } finally { world.free(); }
  }
  return results;
}

export async function compareSupport(sourceRoot, receipt, profile, grade, apron, strip) {
  const taper = strip?.fixtureId === taperId ? strip : undefined;
  const shoulder = taper ? undefined : strip;
  const {objects, nav, R, makeWorld} = await loadProbeInputs(sourceRoot);
  const ramp=nav.lanes[4290], east=nav.lanes[4158];
  assert.ok(ramp.next.includes(4158) && ramp.road==='bi-i5-905-ramp-0' && east.road==='bi-sr905-0');
  let chord=profile ? incomingRampChord(nav,profile) :
    {lanes:[4290,4158],control:[ramp.end,east.start],candidate:[ramp.end,east.start]};
  if (grade) {
    assert.ok(profile,'feeder approach requires the paired navigation profile');
    assert.equal(hash(JSON.stringify(grade)),gradeDigest,'unexpected exit-grade input');
    chord=feederApproach(nav.lanes[3600],grade);
  }
  const results={};
  const fitted = substituteCandidate(objects,receipt);
  if (apron) assert.ok(grade, 'use the paired feeder approach for the apron comparison');
  const baseline = apron ? fitted : objects;
  if (strip) assert.ok(apron, 'strip comparison needs the original approach reference');
  const fullWidth = apron ? withTransitionApron(fitted, apron) : fitted;
  const candidate = taper ? withExitTaper(fitted,taper) : shoulder ? withTransitionApron(fitted, shoulder, true) : fullWidth;
  for (const [name,placements] of [['control',baseline],['candidate',candidate]]) {
    const world=makeWorld({objects:placements});
    try {
      const [start,end]=chord[name];
      results[name]={bodies:world.bodies.len(),colliders:world.colliders.len(),
        forward:probe(world,R,start,end),reverseFacing:probe(world,R,end,start)};
      if (apron) {
        results[name].fullApproaches = [3600,3602].map(laneIndex => {
          const lane = nav.lanes[laneIndex];
          const entry = apronApproach(lane, apron.apron);
          return {laneIndex, forward:probe(world,R,entry,lane.end),
            reverseFacing:probe(world,R,lane.end,entry)};
        });
      }
      if (taper) {
        const centers = stripMidline(taper.patch);
        results[name].taperSegments = centers.slice(1).map((end,i) => ({
          segment:i, forward:probe(world,R,centers[i],end), reverseFacing:probe(world,R,end,centers[i]),
        }));
      }
      if (shoulder) {
        const [entry,exit] = stripMidline(shoulder.apron);
        results[name].shoulderMidline = {forward:probe(world,R,entry,exit),
          reverseFacing:probe(world,R,exit,entry)};
      }
      if (name === 'control' && !profile) {
        const occupancy = recoveryOccupancy(world,R,ramp.end,east.start);
        assert.ok(occupancy.clear.recoveryClear && !occupancy.occupied.recoveryClear);
        assert.equal(occupancy.occupied.obstruction,'peer-brz');
        assert.deepEqual(occupancy.occupied.wheels,occupancy.clear.wheels);
        assert.deepEqual(occupancy.vacated,occupancy.clear);
        results[name].recoveryOccupancy = occupancy;
      }
    } finally {world.free();}
  }
  return {sourceRevision,candidateDigest,profileDigest:profile ? profileDigest : undefined,
    ...(apron && {comparison:taper ? 'fitted-receiver-vs-exit-taper' : shoulder ? 'fitted-receiver-vs-outer-shoulder' : 'fitted-receiver-vs-fitted-receiver-plus-apron',apronDigest}),
    ...(shoulder && {shoulderDigest}), ...(taper && {taperDigest}),
    gradeDigest:grade ? gradeDigest : undefined,lanes:chord.lanes,...results};
}

if (import.meta.main && process.argv[2] === '--partition-witness') {
  assert.ok([6,7].includes(process.argv.length),'expected early arc, graded exterior, partition and optional approach JSON');
  const inputs=process.argv.slice(3).map(path=>JSON.parse(readFileSync(path)));
  console.log(JSON.stringify(await partitionWitnesses(...inputs),null,2));
} else if (import.meta.main && process.argv[2] === '--edge-split-witness') {
  assert.equal(process.argv.length, 6, 'expected main checkout, early arc JSON and edge split JSON');
  const report = await probeEdgeSplit(resolve(process.argv[3]), JSON.parse(readFileSync(process.argv[4])),
    JSON.parse(readFileSync(process.argv[5])));
  console.log(JSON.stringify(report, null, 2));
  if (!report.candidateArc.every(passesRecoveryScreen)) process.exitCode = 1;
} else if (import.meta.main && ['--early-taper-witness','--support-fit-witness'].includes(process.argv[2])) {
  assert.equal(process.argv.length,6,'expected main checkout, earlier arc JSON and taper JSON');
  const report = await compareEarlyTaper(resolve(process.argv[3]),JSON.parse(readFileSync(process.argv[4])),
    JSON.parse(readFileSync(process.argv[5])), {supportFit:process.argv[2] === '--support-fit-witness'});
  console.log(JSON.stringify(report,null,2));
  if (!report.candidateArc.every(passesRecoveryScreen)) process.exitCode=1;
} else if (import.meta.main && process.argv[2] === '--early-arc') {
  assert.equal(process.argv.length,6,'expected main checkout, receiver fit JSON and earlier arc JSON');
  const report = await probeEarlyArc(resolve(process.argv[3]),JSON.parse(readFileSync(process.argv[4])),
    JSON.parse(readFileSync(process.argv[5])));
  console.log(JSON.stringify(report,null,2));
  if (report.fitted.some(p => p.supportedPoses !== p.poses || p.posesBeyondDroop ||
    p.chassisSamples !== p.poses || !(p.minimumChassis?.clearanceM > 0))) process.exitCode=1;
} else if (import.meta.main) {
  assert.ok([4,5,6,7,8].includes(process.argv.length),'expected main checkout, fit JSON, optional profile, exit-grade, apron and shoulder or taper JSON in order');
  const report=await compareSupport(resolve(process.argv[2]),JSON.parse(readFileSync(process.argv[3])),
    process.argv[4] ? JSON.parse(readFileSync(process.argv[4])) : undefined,
    process.argv[5] ? JSON.parse(readFileSync(process.argv[5])) : undefined,
    process.argv[6] ? JSON.parse(readFileSync(process.argv[6])) : undefined,
    process.argv[7] ? JSON.parse(readFileSync(process.argv[7])) : undefined);
  console.log(JSON.stringify(report,null,2));
  // An intentionally failing baseline is part of the paired apron experiment.
  for (const variant of report.apronDigest ? [report.candidate] : [report.control,report.candidate]) {
    const paths = [variant, ...(variant.fullApproaches ?? []), ...(variant.taperSegments ?? []), ...(variant.shoulderMidline ? [variant.shoulderMidline] : [])];
    for (const pose of paths.flatMap(path => [path.forward,path.reverseFacing])) {
      if (process.argv[4] && pose.posesBeyondDroop > 0) process.exitCode=1;
      if (pose.supportedPoses !== pose.poses || pose.chassisSamples !== pose.poses ||
          !(pose.minimumChassis?.clearanceM > 0)) process.exitCode=1;
    }
  }
}
