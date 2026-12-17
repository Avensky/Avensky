// Independent, read-only plan clearance screen for the pinned tangent return.
// No native suspension, vertical contact, traffic permission or installation.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {returnArc} from './i5-sr905-return-arc.mjs';
import {returnSurface} from './i5-sr905-return-surface.mjs';
import {triangles as supportTriangles} from './i5-sr905-support-footprint.mjs';

const pin='8936913b77ce71f693213561c2d261402719a2d1';
const geometry='8a56bd242a752c4e47b23edeba8fa4028e5e348f7a463d9081d1d6f75a8a0556';
const xy=p=>[p.x,p.z], sub=(a,b)=>a.map((v,i)=>v-b[i]);
const dot=(a,b)=>a[0]*b[0]+a[1]*b[1];
const cross=(a,b)=>a[0]*b[1]-a[1]*b[0];
const length=a=>Math.hypot(...a);
const advance=(p,d,t)=>p.map((v,i)=>v+t*d[i]);
const unit=(a,b)=>{const d=sub(b,a), n=length(d);assert.ok(n>0);return d.map(v=>v/n);};
const normal=([x,z])=>[-z,x];
const heading=([x,z])=>Math.atan2(z,x);
const angle=a=>Math.atan2(Math.sin(a),Math.cos(a));
const bounds=poly=>[Math.min(...poly.map(p=>p[0])),Math.min(...poly.map(p=>p[1])),
  Math.max(...poly.map(p=>p[0])),Math.max(...poly.map(p=>p[1]))];
const overlaps=(a,b)=>a[0]<=b[2]&&a[2]>=b[0]&&a[1]<=b[3]&&a[3]>=b[1];
const area=poly=>Math.abs(poly.slice(1,-1).reduce((sum,p,i)=>sum+cross(sub(p,poly[0]),sub(poly[i+2],poly[0])),0))/2;
const rectangle=(center,dir,behind,ahead,width)=>{
  const n=normal(dir);
  return [[-behind,-width],[ahead,-width],[ahead,width],[-behind,width]]
    .map(([x,z])=>advance(advance(center,dir,x),n,z));
};
function clip(poly,a,b,sign) {
  const side=p=>sign*cross(sub(b,a),sub(p,a)), out=[];
  for(let i=0;i<poly.length;i++){
    const p=poly[i],q=poly[(i+1)%poly.length],s=side(p),t=side(q);
    if(s>=0)out.push(p);
    if((s<0&&t>0)||(s>0&&t<0))out.push(advance(p,sub(q,p),s/(s-t)));
  }
  return out;
}
function subtractTriangle(poly,triangle) {
  const orientation=Math.sign(cross(sub(triangle[1],triangle[0]),sub(triangle[2],triangle[0])));
  assert.ok(orientation);
  const outside=[];
  for(let i=0;i<3&&poly.length;i++){
    const a=triangle[i],b=triangle[(i+1)%3];
    const piece=clip(poly,a,b,-orientation);
    if(area(piece)>1e-10)outside.push(piece);
    poly=clip(poly,a,b,orientation);
  }
  return outside;
}
// Subtract the UNION, not the sum, of clipped support triangles: overlapping
// ramps must not conceal a hole elsewhere within a swept chassis rectangle.
export function uncoveredArea(poly,faces) {
  const box=bounds(poly);
  let pieces=[poly];
  for(const face of faces) {
    if(!overlaps(box,bounds(face)))continue;
    pieces=pieces.flatMap(piece=>overlaps(bounds(piece),bounds(face))?subtractTriangle(piece,face):[piece]);
    if(!pieces.length)return 0;
  }
  return pieces.reduce((sum,piece)=>sum+area(piece),0);
}
function pointSegment(p,a,b) {
  const d=sub(b,a), den=dot(d,d);
  const t=den?Math.max(0,Math.min(1,dot(sub(p,a),d)/den)):0;
  return length(sub(p,advance(a,d,t)));
}
function segmentsIntersect(a,b,c,d) {
  const s=(p,q,r)=>cross(sub(q,p),sub(r,p));
  return overlaps(bounds([a,b]),bounds([c,d]))&&s(a,b,c)*s(a,b,d)<=0&&s(c,d,a)*s(c,d,b)<=0;
}
export function segmentPolygonDistance(a,b,poly) {
  const inside=p=>{
    const signs=poly.map((q,i)=>cross(sub(poly[(i+1)%poly.length],q),sub(p,q)));
    return signs.every(x=>x>=0)||signs.every(x=>x<=0);
  };
  if(inside(a)||inside(b))return 0;
  let distance=Infinity;
  for(let i=0;i<poly.length;i++){
    const p=poly[i],q=poly[(i+1)%poly.length];
    if(segmentsIntersect(a,b,p,q))return 0;
    distance=Math.min(distance,pointSegment(a,p,q),pointSegment(b,p,q),pointSegment(p,a,b),pointSegment(q,a,b));
  }
  return distance;
}
function polygonHit(a,b) {
  return a.some((p,i)=>segmentPolygonDistance(p,a[(i+1)%a.length],b)===0)||
    b.some((p,i)=>segmentPolygonDistance(p,b[(i+1)%b.length],a)===0);
}
function triangles(poly){return [[poly[0],poly[1],poly[2]],[poly[0],poly[2],poly[3]]];}
function strip(a,b,halfWidth){return triangles(rectangle(a,unit(a,b),0,length(sub(b,a)),halfWidth));}

// Vehicle envelopes match the established stock chassis screen (905-wheel-paths)
// and the BRZ/SIERRA definitions in vehicle_setup.rs at the pinned revision.
// Independent no-slip front-axle path: exact heading evolution on each straight
// chord; no discontinuity in body heading at the arc's chord boundaries.
export const stock=[
  {id:'brz',frontZ:1.38,rearZ:-1.22,halfWidth:.89,halfLength:2.12,lockRad:.60},
  {id:'sierra',frontZ:2.0058,rearZ:-1.703,halfWidth:1.045,halfLength:2.934,lockRad:.66},
];
export function sweptBoxes(points,vehicle,stepM=.05) {
  const {frontZ,rearZ,halfWidth,halfLength,lockRad}=vehicle;
  const wheelbase=frontZ-rearZ, behind=halfLength+frontZ, ahead=halfLength-frontZ;
  assert.ok([wheelbase,halfWidth,behind,ahead,stepM,lockRad].every(v=>Number.isFinite(v)&&v>0));
  assert.ok(points.length>=2&&points.every(p=>p.length===2&&p.every(Number.isFinite)));
  // Front motion plus rotational motion of any chassis point. Nearest
  // sample bounds every intermediate body by this expanded rectangle.
  const padM=stepM/2*(1+Math.hypot(behind,halfWidth)/wheelbase);
  let yaw=heading(unit(points[0],points[1])), station=0, peakSteer=0;
  const boxes=[];
  for(let i=1;i<points.length;i++){
    const a=points[i-1], b=points[i], direction=unit(a,b), run=length(sub(b,a));
    const target=heading(direction), steer=angle(target-yaw);
    peakSteer=Math.max(peakSteer,Math.abs(steer));
    const count=Math.ceil(run/stepM);
    assert.ok(boxes.length+count<100000,'sweep sample budget exceeded');
    for(let j=i===1?0:1;j<=count;j++){
      const d=run*j/count, poseYaw=target-2*Math.atan(Math.tan(steer/2)*Math.exp(-d/wheelbase));
      const front=advance(a,direction,d), dir=[Math.cos(poseYaw),Math.sin(poseYaw)];
      boxes.push({stationM:station+d,front,yaw:poseYaw,polygon:rectangle(front,dir,behind+padM,ahead+padM,halfWidth+padM)});
      if(j===count)yaw=poseYaw;
    }
    station+=run;
  }
  return {boxes,padM,peakSteerRad:peakSteer,withinLock:peakSteer<=lockRad};
}

// A conservative source-only plan screen: all solid non-terrain authored
// shapes, including normalized compound parts, regardless of height. An
// overlap is a potential blocker, not proof of native chassis contact.
export function obstacleFootprints(objects) {
  return objects.filter(o=>o.solid&&!o.terrain).flatMap(o=>{
    const yaw=o.yaw*Math.PI/180, dir=[Math.cos(yaw),-Math.sin(yaw)], right=normal(dir);
    const parts=o.parts?.length?o.parts:[{position:[0,0,0],size:[1,1,1]}];
    return parts.map((p,i)=>{
      const local=p.position.map((v,k)=>v*o.size[k]), size=p.size.map((v,k)=>v*o.size[k]);
      const center=advance(advance([o.position[0],o.position[2]],dir,local[0]),right,local[2]);
      assert.ok([...center,...size].every(Number.isFinite)&&size.every(v=>v>0),'invalid obstacle '+o.id);
      const polygon=rectangle(center,dir,size[0]/2,size[0]/2,size[2]/2);
      return {id:o.id,part:i,polygon,bounds:bounds(polygon)};
    });
  });
}
export function screenSweep(sweep,roadFaces,laneFaces,neighbors,obstacles) {
  let worstSupport={areaM2:0,stationM:null}, worstLane={areaM2:0,stationM:null};
  const clearances=neighbors.map(n=>({laneIndex:n.laneIndex,reservedHalfWidthM:n.halfWidth,minClearanceM:Infinity,stationM:null}));
  const hits=new Map();
  for(const {polygon,stationM} of sweep.boxes){
    const support=uncoveredArea(polygon,roadFaces), lane=uncoveredArea(polygon,laneFaces);
    if(support>worstSupport.areaM2)worstSupport={areaM2:support,stationM};
    if(lane>worstLane.areaM2)worstLane={areaM2:lane,stationM};
    for(const [i,n] of neighbors.entries()){
      const clearance=segmentPolygonDistance(n.start,n.end,polygon)-n.halfWidth;
      if(clearance<clearances[i].minClearanceM)Object.assign(clearances[i],{minClearanceM:clearance,stationM});
    }
    const box=bounds(polygon);
    for(const o of obstacles)if(overlaps(box,o.bounds)&&polygonHit(polygon,o.polygon)){
      if(!hits.has(o.id))hits.set(o.id,{placementId:o.id,firstStationM:stationM,part:o.part});
    }
  }
  const obstacleHits=[...hits.values()];
  const supported=worstSupport.areaM2<1e-7, withinLane=worstLane.areaM2<1e-7;
  const adjacentClear=clearances.every(c=>c.minClearanceM>0);
  return {poses:sweep.boxes.length,padM:sweep.padM,peakSteerDeg:sweep.peakSteerRad*180/Math.PI,
    withinLock:sweep.withinLock,worstSupport,worstLane,clearances,obstacleHits,supported,withinLane,adjacentClear,
    passed:sweep.withinLock&&supported&&withinLane&&adjacentClear&&!obstacleHits.length};
}
const asset=(revision,path)=>execFileSync('git',['show',revision+':avenlab-server/src/assets/'+path],{maxBuffer:64*1024*1024});
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
export function returnClearance(revision=pin,stepM=.05) {
  assert.equal(revision,pin,'review requires a new pinned shared-world receipt');
  const arc=returnArc(revision),surface=returnSurface(revision);
  assert.equal(surface.geometrySha256,geometry);
  const navBytes=asset(revision,'navigation/binational_practice.json'),worldBytes=asset(revision,'blocks/binational_practice_colliders.json');
  assert.equal(hash(navBytes),surface.navigationSha256);
  assert.equal(hash(worldBytes),surface.collisionSha256);
  const nav=JSON.parse(navBytes),world=JSON.parse(worldBytes);
  assert.equal(nav.map_id,world.map_id);
  assert.equal(world.authored_layout.repeat,false,'repeat instances require a separate obstacle screen');
  assert.equal(world.authored_layout.base,'replace','base geometry requires a separate obstacle screen');
  assert.equal(world.authored_layout.ground,false,'implicit ground requires separate review');
  assert.ok(!world.roads.length&&!world.buildings.length,'legacy world shapes require a separate screen');
  const objects=world.authored_layout.objects, from=nav.lanes[4291],to=nav.lanes[3608];
  assert.ok(objects.every(o=>!o.solid||!o.terrain||!o.parts?.length),'terrain compound parts require separate obstacle review');
  const first=xy(arc.points[0]),last=xy(arc.points.at(-1));
  const u=unit(xy(from.start),xy(from.end)),v=unit(xy(to.start),xy(to.end));
  const leadM=12,tailM=12;
  assert.ok(arc.fromStation>leadM+5 && length(sub(xy(to.end),last))>tailM+5);
  const path=[advance(first,u,-leadM),...arc.points.map(xy),advance(last,v,tailM)];
  const laneFaces=[...strip(xy(from.start),first,surface.halfWidthM),
    ...surface.triangles.map(t=>t.map(([x,,z])=>[x,z])),...strip(last,xy(to.end),surface.halfWidthM)];
  const roadFaces=arc.supports.flatMap(({id})=>supportTriangles(objects.find(o=>o.id===id)));
  const neighbor=nav.lanes[3607], opposite=nav.lanes[4290];
  const oppDir=unit(xy(opposite.start),xy(opposite.end));
  assert.ok(dot(oppDir,u)<-1+1e-8);
  const oppositeSpacing=Math.abs(cross(u,sub(xy(opposite.end),xy(from.start))));
  const neighbors=[{laneIndex:3607,start:xy(neighbor.start),end:xy(neighbor.end),halfWidth:surface.halfWidthM},
    {laneIndex:4290,start:xy(opposite.start),end:xy(opposite.end),halfWidth:oppositeSpacing/2}];
  const obstacles=obstacleFootprints(objects);
  const vehicles=stock.map(vehicle=>({id:vehicle.id,...screenSweep(sweptBoxes(path,vehicle,stepM),roadFaces,laneFaces,neighbors,obstacles)}));
  return {fixtureId:surface.fixtureId,revision,worldId:surface.worldId,geometrySha256:geometry,
    collisionSha256:surface.collisionSha256,navigationSha256:surface.navigationSha256,
    sourceAdjacency:surface.sourceAdjacency,stepM,leadM,tailM,oppositeSpacingM:oppositeSpacing,
    obstaclesScreened:obstacles.length,vehicles,
    status:vehicles.every(v=>v.passed)?'offline-clearance-pass-native-held':'blocked-offline-clearance',
    activation:'inactive',evidence:'conservative planar chassis, named pavement and source non-terrain obstacle screen; no vertical/native contact or production navigation evidence'};
}
if(import.meta.main)console.log(JSON.stringify(returnClearance(process.argv[2]),null,2));
