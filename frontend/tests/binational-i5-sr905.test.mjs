import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import test from 'node:test';
import RAPIER from '@dimforge/rapier3d-compat';
import installed from '../../avenlab-server/src/assets/blocks/binational_practice_colliders.json' with {type:'json'};
import {buildDrivingMap} from '../src/navigation/lanes/drivingLanes.ts';
import {routePoints} from '../src/navigation/lanes/laneRoute.ts';
import {driveLane,pilotCourse,previewStep,startPilot} from '../src/navigation/lanes/lanePilot.ts';
import {offsetSocketFillet} from '../src/navigation/lanes/offsetSocketTurn.ts';
import {landSurvey, terrainFaces} from '../src/worldBuilder/generation/landSurvey.ts';
import {makeWorld} from './fixtures/threeCityCollisionWorld.mjs';

const ids = ['bi-i5-0-1','bi-i5-1-0','bi-sr905-west-0','bi-sr905-0','bi-i5-905-ramp-0'];
const {objects} = installed.authored_layout;
const pieces = ids.map(id => objects.find(o => o.id === id));
const [south,north,west,east,ramp] = pieces;
const map = buildDrivingMap(objects);
const rampLane = map.lanes.findIndex(l => l.road===ramp.id && l.end.x>l.start.x);
const incoming = map.lanes.flatMap((l,i) => l.road===south.id && l.next.includes(rampLane) ? [i] : []);
const turn = i => routePoints(map,[i,rampLane],map.lanes[i].start,map.lanes[rampLane].end);

test('I-5 / SR-905 keeps all five footprints, both sockets and west lane support', () => {
  // Horizontal mesh fingerprint of the installed ea8644b baseline. A missing
  // lane or a cut under the overlapping centre lines must fail this guard.
  const xz = ([x,,z]) => [x,z];
  const rows = pieces.map(o => [o.id,xz(o.position),xz(o.size),o.terrain.points.map(xz)]);
  assert.equal(createHash('sha256').update(JSON.stringify(rows)).digest('hex'),
    'c1ced059b820acddb074e2613709fec274544444259597b21561ddababa10718');
  for (const o of pieces) {
    assert.ok(o.solid && !o.yaw && o.terrain.traffic === 'two-way');
    assert.equal(o.terrain.columns,2);
  }
  for (const [i,y] of [[0,4.57],[2,6.24]]) {
    const [a,b] = ramp.terrain.points.slice(i,i+2);
    assert.ok(Math.abs(ramp.position[1]+ramp.size[1]*(a[1]+b[1])/2-y)<.00001);
  }
  // Each shared face is a triangle of a single affine surface. Checking the
  // corners bounds the error on the entire overlap, including both shoulders.
  const [a,b,c] = [...terrainFaces([ramp])][0];
  const u = b.map((v,i)=>v-a[i]), v = c.map((w,i)=>w-a[i]);
  const det = u[0]*v[2]-u[2]*v[0];
  const gx = (u[1]*v[2]-u[2]*v[1])/det, gz = (u[0]*v[1]-u[1]*v[0])/det;
  assert.ok(Math.hypot(gx,gz)<.03);
  for (const o of pieces) {
    const faces = [...terrainFaces([o])];
    const landing = o===south || o===west ? faces.slice(-2) : faces.slice(0,2);
    for (const [x,y,z] of landing.flat()) {
      assert.ok(Math.abs(y-a[1]-gx*(x-a[0])-gz*(z-a[2]))<.00001,o.id);
    }
  }
  // Formerly a 0.645855 m step at the first point where 3602 met SR-905.
  for (const o of [south,west]) {
    const height = landSurvey([o])(1078.6669084711923,2085.529244794073);
    assert.ok(Math.abs(height-5.097693)<.00001);
  }
});

test('all three legal approaches turn forward and retain GPS guidance when the locator changes roads', t => {
  assert.equal(incoming.length,3);
  for (const from of incoming) {
    const fit = offsetSocketFillet(map,from,rampLane);
    assert.ok(fit && fit.radius>=7);
    const points=turn(from), course=pilotCourse({points}), car=startPilot(course);
    assert.deepEqual(points[0],map.lanes[from].start);
    assert.deepEqual(points.at(-1),map.lanes[rampLane].end);
    const middle=fit.points[Math.floor(fit.points.length/2)];
    const outgoing=map.lanes[rampLane];
    const remaining=routePoints(map,[rampLane],outgoing.start,outgoing.end,middle);
    assert.ok(Math.hypot(remaining[0].x-middle.x,remaining[0].z-middle.z)<.001);
    let metres=0, worst=0;
    for (let i=0;i<900 && metres<course.length-1.2;i++) {
      const control=driveLane(course,car,metres);
      metres=control.metres;
      const guide=course.sample(metres);
      worst=Math.max(worst,Math.hypot(car.x-guide.x,car.z-guide.z));
      previewStep(car,control,1/30);
    }
    assert.ok(metres>=course.length-1.2 && worst<.4);
    t.diagnostic(JSON.stringify({radiusM:fit.radius,previewDeviationM:worst}));
  }
});

test('Rapier wheel rays follow the installed I-5 exits and overlapping SR-905 lane', async t => {
  await RAPIER.init();
  const {lanes} = map;
  // Locate by geometry so additions in another district may renumber lanes.
  function find(road,x,z) {
    const lane = lanes.find(l => l.road===road.id && Math.hypot(l.start.x-x,l.start.z-z)<.05);
    assert.ok(lane,road.id);
    return lane;
  }
  const entry = find(south,1162.28,2152.70), exit = find(ramp,1061.22,2085.24);
  const westLane = find(west,1040.47,2098.79);
  assert.ok(entry.next.includes(lanes.indexOf(exit)));
  assert.ok(exit.next.some(i => lanes[i].road===east.id));
  assert.ok(entry.next.some(i => lanes[i].road===north.id));
  assert.ok(westLane.next.some(i => lanes[i].road===east.id));

  // Independently probe the full 3.65 m lane width on its named ribbon.
  const westPavement = landSurvey([west]), {start,end}=westLane;
  const dx=end.x-start.x, dz=end.z-start.z, span=Math.hypot(dx,dz);
  for (let s=0;s<=span;s+=.25) for (const side of [-1.825,1.825]) {
    const y=westPavement(start.x+(dx*s-dz*side)/span,start.z+(dz*s+dx*side)/span);
    assert.ok(Number.isFinite(y),'west SR-905 lost its own pavement');
  }
  const survey = landSurvey(pieces);
  const world = makeWorld({objects:objects.filter(o => pieces.includes(o) || o.id.startsWith('binational-land-'))});
  let samples=0, worst=0;
  try {
    for (const path of [...incoming.map(turn),[westLane.start,westLane.end]]) {
      for (let j=1;j<path.length;j++) {
        const a=path[j-1], b=path[j], dx=b.x-a.x, dz=b.z-a.z;
        const length=Math.hypot(dx,dz), count=Math.ceil(length/.25);
        for (let i=0;i<=count;i++) for (const offset of [-.85,0,.85]) {
          const x=a.x+dx*i/count-offset*dz/length, z=a.z+dz*i/count+offset*dx/length;
          const y=survey(x,z);
          assert.ok(Number.isFinite(y),'missing pavement at '+[x,z]);
          if (!offset) assert.ok(Math.abs(y-a.y-(b.y-a.y)*i/count)<.003,'GPS misses road');
          const ray=new RAPIER.Ray({x,y:y+1,z},{x:0,y:-1,z:0});
          const hit=world.castRayAndGetNormal(ray,2,true);
          assert.ok(hit && hit.normal.y>.99 && ids.includes(hit.collider.parent().userData.id));
          worst=Math.max(worst,Math.abs(hit.toi-1));
          samples++;
        }
      }
    }
    assert.ok(worst<.001);
    t.diagnostic(JSON.stringify({samples,maximumHeightErrorM:worst}));
  } finally {world.free();}
});
