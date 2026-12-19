import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import chart from '../../avenlab-server/src/assets/south-bay-fleet.json' with {type:'json'};
import {bayFleet,bayPose} from '../src/world/southBayFleet.ts';

const map=new URL('../../avenlab-server/src/assets/blocks/binational_practice_colliders.json',import.meta.url);
const {objects}=JSON.parse(readFileSync(process.env.AVENSKY_COLLIDER_MAP??map,'utf8')).authored_layout;

function rectangle(x,z,w,d,angle) {
  const c=Math.cos(angle),s=Math.sin(angle);
  return [[-1,-1],[1,-1],[1,1],[-1,1]].map(([u,v])=>[x+(u*w*c+v*d*s)/2,z+(v*d*c-u*w*s)/2]);
}

// A positive separating-axis gap is a conservative lower bound on
// horizontal clearance. Check the actual curved bridge panels rather
// than the broad bounding box encompassing its whole turn.
function clearance(a,b) {
  let best=-Infinity;
  for(const polygon of [a,b])for(let i=0;i<polygon.length;i++) {
    const [x,z]=polygon[i],[u,v]=polygon[(i+1)%polygon.length];
    const span=Math.hypot(u-x,v-z);
    if(span<1e-6)continue;
    const project=([p,q])=>((v-z)*p-(u-x)*q)/span;
    const left=a.map(project),right=b.map(project);
    best=Math.max(best,Math.min(...left)-Math.max(...right),Math.min(...right)-Math.max(...left));
  }
  return best;
}

function footprints(o) {
  const [x,,z]=o.position, [w,,d]=o.size, angle=o.yaw*Math.PI/180;
  if(!o.terrain)return [rectangle(x,z,w,d,angle)];
  const c=Math.cos(angle),s=Math.sin(angle);
  const p=o.terrain.points.map(([u,,v])=>[x+c*w*u+s*d*v,z+c*d*v-s*w*u]);
  const faces=[],n=o.terrain.columns;
  for(let i=0;i<p.length-n;i++)if((i+1)%n)faces.push([p[i],p[i+1],p[i+1+n],p[i+n]]);
  return faces;
}

test('shipping clears Coronado Bridge, the glass course and adjacent hulls through each turn',t=>{
  const features=objects.filter(o=>o.solid && /^(?:bay-bridge-|bay-pier-|south-bay-glass-run-|mts-track-|mts-platform-)/.test(o.id));
  const panels=features.flatMap(o=>footprints(o).map(polygon=>({id:o.id,polygon})));
  assert.ok(panels.some(p=>p.id.startsWith('bay-bridge-')));
  assert.ok(panels.some(p=>p.id.startsWith('south-bay-glass-run-')));
  const ships=bayFleet.filter(v=>v.course==='shipping').map(vessel=>{
    const hull=objects.find(o=>o.id===vessel.id);
    const start=bayPose(vessel,0);
    assert.ok(hull && Math.hypot(hull.position[0]-start.x,hull.position[2]-start.z)<.001,'Regenerate '+vessel.id);
    return seconds=>{
      const {x,z,yaw}=bayPose(vessel,seconds);
      return rectangle(x,z,hull.size[0],hull.size[2],yaw-start.yaw+hull.yaw*Math.PI/180);
    };
  });
  assert.equal(ships.length,3);
  let bank=Infinity,separation=Infinity,nearest;
  for(let step=0;step<720;step++) {
    const hulls=ships.map(ship=>ship(chart.courses.shipping.period*step/720));
    for(const [i,hull] of hulls.entries()) {
      for(const other of hulls.slice(i+1))separation=Math.min(separation,clearance(hull,other));
      const x=(hull[0][0]+hull[2][0])/2,z=(hull[0][1]+hull[2][1])/2;
      for(const {id,polygon} of panels) {
        if(polygon.every(p=>p[0]<x-50)||polygon.every(p=>p[0]>x+50)
          ||polygon.every(p=>p[1]<z-50)||polygon.every(p=>p[1]>z+50))continue;
        const gap=clearance(hull,polygon);
        if(gap<bank){bank=gap;nearest=id;}
      }
    }
  }
  t.diagnostic('Minimum sampled clearance in metres to '+nearest+' '+bank.toFixed(2)+', between ships '+separation.toFixed(2));
  assert.ok(bank>3,nearest+' encroaches on the shipping lane');
  assert.ok(separation>5,'Insufficient hull separation');
});
