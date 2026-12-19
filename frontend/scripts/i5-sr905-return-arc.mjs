// Disposable centreline study for the westbound ramp returning to I-5.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {sharedLanding, exitChord} from './i5-sr905-shared-landing.mjs';
import {supportSampler} from './i5-sr905-receiver-fit.mjs';

const cross = (a,b) => a.x*b.z-a.z*b.x;
const diff = (a,b) => ({x:a.x-b.x,z:a.z-b.z});
const advance = (p,d,t) => ({x:p.x+d.x*t,z:p.z+d.z*t});
function direction(lane) {
  const d = diff(lane.end,lane.start), length = Math.hypot(d.x,d.z);
  assert.ok(length > 0);
  return {x:d.x/length,z:d.z/length,length};
}

// The two directed lines intersect at I. Tangency points lie at equal
// distances R*tan(|turn|/2) before and after I on their respective lines.
export function tangentArc(from,to,radiusM) {
  const u = direction(from), v = direction(to);
  const determinant = cross(u,v);
  assert.ok(Number.isFinite(radiusM) && radiusM > 0 && Math.abs(determinant)>1e-8,
    'expected a finite radius and intersecting directions');
  const angle = Math.atan2(determinant,u.x*v.x+u.z*v.z);
  const tangent = radiusM*Math.tan(Math.abs(angle)/2);
  const delta = diff(to.start,from.start);
  const fromStation = cross(delta,v)/determinant-tangent;
  const toStation = cross(delta,u)/determinant+tangent;
  assert.ok(fromStation>=0 && fromStation<=u.length && toStation>=0 && toStation<=v.length,
    'tangent lies outside its directed lane');
  const start = advance(from.start,u,fromStation), end = advance(to.start,v,toStation);
  const center = advance(start,{x:-u.z,z:u.x},Math.sign(angle)*radiusM);
  const radial = diff(start,center);
  const count = Math.ceil(Math.abs(angle)/(Math.PI/90)); // at most 2 degrees per chord
  const points = Array.from({length:count+1},(_,i) => {
    const t = angle*i/count, c = Math.cos(t), s = Math.sin(t);
    return {x:center.x+radial.x*c-radial.z*s,z:center.z+radial.x*s+radial.z*c};
  });
  assert.ok(Math.hypot(points.at(-1).x-end.x,points.at(-1).z-end.z)<1e-8);
  return {radiusM,turnDeg:angle*180/Math.PI,fromStation,toStation,
    beforeSocketM:u.length-fromStation,points};
}

// Each profile is affine over this interval. Its upper envelope can change
// slope at a crossing, so endpoints alone can understate the height error.
export function topHeightError(profiles) {
  if (!profiles.length) return null;
  const at = (p,t) => p.startOffsetM+(p.endOffsetM-p.startOffsetM)*t;
  const stations = [0,1];
  for (const [i,a] of profiles.entries()) for (const b of profiles.slice(i+1)) {
    const lo = at(a,0)-at(b,0), hi = at(a,1)-at(b,1);
    if (lo*hi<0) stations.push(lo/(lo-hi));
  }
  return Math.max(...stations.map(t=>Math.abs(Math.max(...profiles.map(p=>at(p,t))))));
}

export function returnArc(revision) {
  const landing = sharedLanding(revision);
  const asset = path => JSON.parse(execFileSync('git',['show',revision+':avenlab-server/src/assets/'+path],
    {maxBuffer:64*1024*1024}));
  const {lanes} = asset('navigation/binational_practice.json');
  const from = lanes[4291], to = lanes[3608];
  assert.equal(from.road,'bi-i5-905-ramp-0');
  assert.equal(to.road,'bi-i5-1-0');
  assert.ok(from.next.includes(3608) && from.to===to.from);
  const objects = asset('blocks/binational_practice_colliders.json').authored_layout.objects;
  const supports = landing.supports.map(row=>objects.find(o=>o.id===row.id));
  const samplers = supports.map(supportSampler);
  const arc = tangentArc(from,to,15);
  const points = arc.points.map(p => {
    const heights = samplers.map(sample=>sample([p.x,p.z])).filter(Number.isFinite);
    assert.ok(heights.length,'arc vertex outside named pavement');
    return {...p,y:Math.max(...heights)};
  });
  const chords = points.slice(1).map((end,i)=>exitChord(points[i],end,supports));
  const joinError = (lane,station,point) => point.y-(lane.start.y+
    (lane.end.y-lane.start.y)*station/direction(lane).length);
  return {fixtureId:'south-bay-i5-return-arc-v1',revision,mapId:landing.worldId,
    collisionSha256:landing.collisionSha256,navigationSha256:landing.navigationSha256,
    sourceAdjacency:[4291,3608],supports:landing.supports,...arc,points,
    uncoveredM:chords.reduce((sum,chord)=>sum+chord.uncoveredM,0),
    maxTopHeightErrorM:Math.max(...chords.flatMap(chord=>chord.intervals
      .map(interval=>topHeightError(interval.profiles))).filter(Number.isFinite)),
    entryHeightDeltaM:joinError(from,arc.fromStation,points[0]),
    exitHeightDeltaM:joinError(to,arc.toStation,points.at(-1))};
}

if (import.meta.main) console.log(JSON.stringify(returnArc(process.argv[2]),null,2));
