import assert from 'node:assert/strict';
import test from 'node:test';
import installed from '../../avenlab-server/src/assets/blocks/binational_practice_colliders.json' with {type:'json'};
import {buildDrivingMap,drivingRoadBlocker,laneTurn,distance} from '../src/navigation/lanes/drivingLanes.ts';
import {laneObstacles} from '../src/navigation/lanes/laneObstacles.ts';
import {lanePath,locateLane,routePoints} from '../src/navigation/lanes/laneRoute.ts';
import {offsetSocketFillet} from '../src/navigation/lanes/offsetSocketTurn.ts';
import {deckBreak} from '../src/navigation/lanes/viaductLaneSurface.ts';

// Use the actual installed carriageway and repaired Palm approach, including
// their logical socket offsets and physical deck triangles. The bounded graph
// avoids rebuilding unrelated world geometry for this junction regression.
const owners=new Set(['south-bay-i5-link-south-south-0-78','bin-ib-palm-0']);
const objects=installed.authored_layout.objects.filter(item=>owners.has(item.id));
const map=buildDrivingMap(objects);
const unchanged=JSON.stringify(map),fits=[];
for(const [from,lane] of map.lanes.entries())for(const to of lane.next){
  const fit=offsetSocketFillet(map,from,to);
  if(fit)fits.push({from,to,fit});
}
const selected=fits.find(({fit})=>fit.radius===6&&Math.abs(fit.points[0].x-876.46134)<.01);
assert.ok(selected,'The tested Palm travel lane must have a supported six metre turn');
const {from,to,fit}=selected,path=[...fit.incoming,...fit.outgoing],
  start=map.lanes[path[0]].start,end=map.lanes[path.at(-1)].end;
const heading=lane=>Math.atan2(lane.end.x-lane.start.x,lane.end.z-lane.start.z);
const gap=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);

function originalPoints(path,start,end){
  const points=[start];
  for(let i=0;i<path.length-1;i++){
    const a=map.lanes[path[i]],b=map.lanes[path[i+1]],seam=deckBreak(a,points.at(-1),a.end);
    if(seam)points.push(seam);
    points.push(a.end,...laneTurn(a,b));
  }
  const seam=deckBreak(map.lanes[path.at(-1)],points.at(-1),end);
  if(seam)points.push(seam);
  points.push(end);
  return points.filter((p,i)=>!i||distance(p,points[i-1])>.005);
}

test('the actual offset socket uses a forward tangent turn and keeps its legal graph and endpoints',()=>{
  const points=routePoints(map,path,start,end),entry=points.findIndex(p=>gap(p,fit.points[0])<1e-6),
    exit=points.findIndex(p=>gap(p,fit.points.at(-1))<1e-6);
  assert.ok(entry>0&&exit>entry);
  assert.deepEqual(points[0],start);assert.deepEqual(points.at(-1),end);
  assert.equal(fit.radius,6);
  assert.ok(Math.abs(fit.angle)*180/Math.PI>117&&Math.abs(fit.angle)*180/Math.PI<119);
  for(let i=entry;i<=exit;i++){
    const a=points[i-1],b=points[i],c=points[i+1];
    if(!a||!c)continue;
    const u=[b.x-a.x,b.z-a.z],v=[c.x-b.x,c.z-b.z];
    const cosine=(u[0]*v[0]+u[1]*v[1])/(Math.hypot(...u)*Math.hypot(...v));
    assert.ok(cosine>Math.cos(.05),'No reversing hook or abrupt heading jump may remain');
  }
  assert.strictEqual(offsetSocketFillet(map,from,to),fit,'Reuse immutable fit geometry');
  assert.equal(JSON.stringify(map),unchanged,'Fitting must not alter lanes, nodes or legal movements');
  const blocked={...map,lanes:map.lanes.map((lane,i)=>i===from?{...lane,next:lane.next.filter(id=>id!==to)}:lane)};
  assert.equal(offsetSocketFillet(blocked,from,to),undefined,'A nearby socket cannot create a prohibited movement');
  assert.equal(offsetSocketFillet(JSON.parse(unchanged),from,to),undefined,
    'A serialized graph without its physical deck/blocker bindings cannot authorize a new curve');
});

test('an edited barrier on the fillet is rejected even when the original legal route stays clear',()=>{
  const p=fit.points[17],barrier={id:'test-offset-socket-barrier',name:'Temporary barrier',piece:'barrier',
    position:[p.x,p.y+.05,p.z],size:[.2,1,.2],yaw:0,color:'#555555',solid:true,locked:false,
    parts:[{shape:'box',position:[0,.5,0],size:[1,1,1],solid:true}]};
  const old=originalPoints(path,start,end),blocked=laneObstacles([barrier],new Set(),.85,1.5),
    a=map.lanes[from],b=map.lanes[to];
  assert.ok(old.every((point,i)=>!i||!blocked(old[i-1],point,a.road,b.road)),
    'The regression must isolate the added curve, not close an original approach span');
  const edited=buildDrivingMap([...objects,barrier]);
  const match=lane=>edited.lanes.findIndex(other=>other.road===lane.road&&distance(other.start,lane.start)<1e-6&&distance(other.end,lane.end)<1e-6);
  const first=match(a),last=match(b);
  assert.ok(first>=0&&last>=0&&edited.lanes[first].next.includes(last),'The original graph movement remains legal');
  assert.ok(drivingRoadBlocker(edited)(fit.points[16],fit.points[17],a.road,b.road));
  assert.equal(offsetSocketFillet(edited,first,last),undefined,'The optional curve must honor the same native obstacle policy');
  assert.strictEqual(offsetSocketFillet(map,from,to),fit,'A changed map cannot overwrite another graph’s cached fit');
});

test('partial static routes preserve exact requested endpoints when a supported forward fit is unavailable',()=>{
  const late=map.lanes[from].start,partial=[from,...fit.outgoing];
  const tail=routePoints(map,partial,late,end);
  assert.deepEqual(tail,originalPoints(partial,late,end),'A late fixed start must not be moved onto an earlier arc');
  const early=map.lanes[to].start,short=[...fit.incoming,to],head=routePoints(map,short,start,early);
  assert.deepEqual(head,originalPoints(short,start,early),'A destination inside the trimmed socket must stay exact');
});

test('live guidance crops the same turn through sibling-lane and outgoing-lane locator changes',t=>{
  const destination=locateLane(map,end,heading(map.lanes[path.at(-1)])),observed=[];
  for(const index of [2,10,20,25,30,35,40,48]){
    const p=fit.points[index],a=fit.points[index-1],b=fit.points[index+1],pose={...p,y:p.y+.9},
      current=locateLane(map,pose,Math.atan2(b.x-a.x,b.z-a.z)),remaining=lanePath(map,current,destination);
    assert.ok(remaining?.length,'The same declared movement must remain reachable');
    const points=routePoints(map,remaining,current.point,destination.point,pose);
    assert.ok(gap(points[0],p)<.03,`A live position at arc sample ${index} must not jump to another lane or earlier span: ${JSON.stringify(points[0])}`);
    assert.ok(Math.abs(points[0].y-p.y)<.03,'Guidance stays on pavement, not chassis telemetry height');
    assert.deepEqual(points.at(-1),destination.point);
    const retained=points.filter(q=>fit.points.some(r=>gap(q,r)<1e-6));
    const stations=retained.map(q=>fit.points.findIndex(r=>gap(q,r)<1e-6));
    assert.ok(stations.length>1&&stations.every((station,i)=>station>=index&&(!i||station>stations[i-1])),
      'The returned curve must be a forward suffix, without restored approach spans');
    observed.push({sample:index,road:map.lanes[current.lane].road,lane:current.lane});
  }
  assert.ok(observed.some(row=>row.road==='bin-ib-palm-0'),'Exercise the outgoing-lane recovery, not only an explicit join');
  t.diagnostic(JSON.stringify(observed));
});
