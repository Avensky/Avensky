import assert from 'node:assert/strict';
import test from 'node:test';
import installed from '../../avenlab-server/src/assets/blocks/binational_practice_colliders.json' with {type:'json'};
import {terrainFaces,landSurvey} from '../src/worldBuilder/generation/landSurvey.ts';
import {southBayNavigationSection} from '../src/navigation/lanes/southBayNavigation.ts';
import {buildDrivingMap} from '../src/navigation/lanes/drivingLanes.ts';
import {routePoints} from '../src/navigation/lanes/laneRoute.ts';
import {driveLane,pilotCourse,previewStep,startPilot} from '../src/navigation/lanes/lanePilot.ts';

const {objects}=installed.authored_layout;
const ids=[
  ...['off-s','on-s','off-n','on-n'].map(turn=>'ramp-center-sr54-'+turn),
  ...[1,2,3,4].map(turn=>'ramp-sr54-sr125-'+turn),
];
const owner=id=>southBayNavigationSection(id)?.roadId;
const roads=objects.filter(o=>owner(o.id)&&o.solid&&o.terrain?.surface==='firm');
const cross=(a,b,p)=>(b[0]-a[0])*(p[2]-a[2])-(b[2]-a[2])*(p[0]-a[0]);

// Clip each triangle independently. The same pair of ramps can have a
// common approach and a second, separated crossing much farther along.
function overlap(a,b){
  let polygon=a;
  const winding=Math.sign(cross(...b));
  for(let i=0;i<3&&polygon.length;i++){
    const side=p=>winding*cross(b[i],b[(i+1)%3],p);
    const points=polygon;
    polygon=[];
    let p=points.at(-1),u=side(p);
    for(const q of points){
      const v=side(q);
      if((u<0)!==(v<0))polygon.push(p.map((n,k)=>n+(q[k]-n)*u/(u-v)));
      if(v>=0)polygon.push(q);
      p=q;u=v;
    }
  }
  return polygon;
}
function height([a,b,c],p){
  return (a[1]*cross(b,c,p)+b[1]*cross(c,a,p)+c[1]*cross(a,b,p))/cross(a,b,c);
}

test('eastern SR-54 has flush landings and separate decks at its repeat crossings',t=>{
  const faces=roads.flatMap(o=>Array.from(terrainFaces([o]),tri=>{
    const xs=tri.map(p=>p[0]),zs=tri.map(p=>p[2]);
    return {tri,id:owner(o.id),x0:Math.min(...xs),x1:Math.max(...xs),z0:Math.min(...zs),z1:Math.max(...zs)};
  })).filter(face=>face.x1>1000);
  let maxStep=0,minSeparation=Infinity;
  const joins=new Set(),crossings=new Set();
  for(const id of ids){
    const panels=faces.filter(face=>face.id===id);
    assert.ok(panels.length,id);
    const sign=Math.sign(cross(...panels[0].tri));
    for(const a of panels){
      assert.ok(sign*cross(...a.tri)>1e-7,'Fold or collapsed road at '+id);
      for(const b of faces){
        if(id===b.id || b.x0>a.x1 || b.z0>a.z1 || a.x0>b.x1 || a.z0>b.z1)continue;
        const polygon=overlap(a.tri,b.tri);
        let area=0;
        for(let k=2;k<polygon.length;k++)area+=Math.abs(cross(polygon[0],polygon[k-1],polygon[k]))/2;
        if(area<1e-6)continue;
        // An affine height difference reaches its extrema at polygon corners.
        const dy=polygon.map(p=>height(a.tri,p)-height(b.tri,p));
        const low=Math.min(...dy),high=Math.max(...dy),key=[id,b.id].sort().join('/');
        const gap=Math.max(low,-high),step=Math.max(Math.abs(low),Math.abs(high));
        assert.ok(gap>=4.95 || step<=.03,key+' intersects at '+polygon[0]+' with offsets '+[low,high]);
        if(gap>=4.95){crossings.add(key);minSeparation=Math.min(minSeparation,gap);}
        else {joins.add(key);maxStep=Math.max(maxStep,step);}
      }
    }
  }
  for(const [i,other] of [[0,'sr54-east-7'],[1,'sr54-east-7'],[4,ids[5]],[6,ids[7]],[7,'sr125-north-4']]){
    const key=[ids[i],other].sort().join('/');
    assert.ok(joins.has(key)&&crossings.has(key),'Missing shared landing or later crossing for '+key);
  }
  t.diagnostic(JSON.stringify({maxStep,minSeparation}));
});

test('the eastern ramps stay clear of the columns supporting other decks',()=>{
  const columns=objects.filter(o=>o.piece==='bridge-support');
  for(const road of roads.filter(o=>ids.includes(owner(o.id)))){
    const ground=landSurvey([road]);
    for(const col of columns){
      const [x,bottom,z]=col.position,[width,h,depth]=col.size;
      const hit=ground.footprint(x,z,width,depth,col.yaw);
      if(!hit)continue;
      assert.ok(hit.low>=bottom+h || hit.high+4.65<bottom,road.id+' hits '+col.id);
    }
  }
});

test('the editor pilot follows all eight eastern ramps between their declared sockets',t=>{
  const map=buildDrivingMap(objects);
  const road=i=>owner(map.lanes[i].road);
  const previous=map.lanes.map(()=>[]);
  map.lanes.forEach((l,i)=>l.next.forEach(j=>previous[j].push(i)));
  let total=0,worst=0,length=0;
  for(const id of ids){
    const lanes=map.lanes.flatMap((_,i)=>road(i)===id?[i]:[]);
    const entries=lanes.filter(i=>!previous[i].some(j=>road(j)===id));
    assert.equal(entries.length,1,id);
    const first=entries[0],path=[first];
    while(path.length<lanes.length){
      const next=map.lanes[path.at(-1)].next.filter(i=>road(i)===id);
      assert.equal(next.length,1,id);
      assert.ok(!path.includes(next[0]),'Cycle on '+id);
      path.push(next[0]);
    }
    const last=path.at(-1);
    // The north end of SR-125 is an external survey boundary.
    if(id!=='ramp-sr54-sr125-3')assert.ok(previous[first].length,'No inlet at '+id);
    if(id!=='ramp-sr54-sr125-1')assert.ok(map.lanes[last].next.length,'No outlet at '+id);
    const points=routePoints(map,path,map.lanes[first].start,map.lanes[last].end);
    const course=pilotCourse({points}),car=startPilot(course);
    let metres=0;
    for(let k=0;k<3600&&metres<course.length-1.2;k++){
      const control=driveLane(course,car,metres);
      metres=control.metres;
      const target=course.sample(metres);
      worst=Math.max(worst,Math.hypot(car.x-target.x,car.z-target.z));
      previewStep(car,control,1/30);
    }
    assert.ok(metres>=course.length-1.2 && worst<.4,'Pilot missed the ramp at '+id);
    total+=lanes.length;
    length+=course.length;
  }
  t.diagnostic(JSON.stringify({lanes:total,guideLengthM:length,maxPreviewErrorM:worst}));
});
