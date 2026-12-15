import assert from 'node:assert/strict';
import test from 'node:test';
import installed from '../../avenlab-server/src/assets/blocks/binational_practice_colliders.json' with {type:'json'};
import {landSurvey,terrainFaces} from '../src/worldBuilder/generation/landSurvey.ts';
import {southBayNavigationSection} from '../src/navigation/lanes/southBayNavigation.ts';
import {buildDrivingMap} from '../src/navigation/lanes/drivingLanes.ts';
import {routePoints} from '../src/navigation/lanes/laneRoute.ts';
import {pilotCourse,startPilot,driveLane,previewStep} from '../src/navigation/lanes/lanePilot.ts';

const {objects}=installed.authored_layout;
const owner=o=>southBayNavigationSection(o)?.roadId;
const sockets=[
  ['i805-north-5','sr54-east-6'],['i805-north-7','sr54-west-5'],
  ['i805-south-4','sr54-east-4'],['i805-south-2','sr54-west-8'],
  ['sr54-east-4','i805-north-7'],['sr54-east-1','i805-south-7'],
  ['sr54-west-3','i805-north-9'],['sr54-west-5','i805-south-4'],
];
const ramps=sockets.map((_,i)=>'ramp-i805-sr54-'+(i+1));
const roads=objects.filter(o=>owner(o.id)&&o.terrain?.surface==='firm'&&o.solid
  &&o.position[0]+o.size[0]/2>=440&&o.position[0]-o.size[0]/2<=1000
  &&o.position[2]+o.size[2]/2>=390&&o.position[2]-o.size[2]/2<=980);
const cross=(a,b,q)=>(b[0]-a[0])*(q[2]-a[2])-(b[2]-a[2])*(q[0]-a[0]);

// Each clipped vertex keeps its height on the first panel. Subtract the
// second panel's plane there. A shared approach and a separate bridge can
// belong to the same two roads, so classify individual overlaps.
function verticalRange(source,clip){
  let ring=source;
  const area=cross(...clip);
  for(let i=0;i<3&&ring.length;i++){
    const distance=p=>Math.sign(area)*cross(clip[i],clip[(i+1)%3],p);
    const old=ring;
    ring=[];
    let p=old.at(-1),u=distance(p);
    for(const q of old){
      const v=distance(q);
      if((u<0)!==(v<0))ring.push(p.map((n,k)=>n+(q[k]-n)*u/(u-v)));
      if(v>=0)ring.push(q);
      p=q;u=v;
    }
  }
  let footprint=0;
  for(let i=2;i<ring.length;i++)footprint+=Math.abs(cross(ring[0],ring[i-1],ring[i]))/2;
  if(footprint<1e-6)return;
  const [a,b,c]=clip;
  const diff=ring.map(p=>p[1]-(a[1]*cross(b,c,p)+b[1]*cross(c,a,p)+c[1]*cross(a,b,p))/area);
  return [Math.min(...diff),Math.max(...diff)];
}

test('the eight I-805 and SR-54 ramps have upright panels, level connections and distinct crossing decks',t=>{
  const faces=roads.flatMap(o=>Array.from(terrainFaces([o]),tri=>{
    const x=tri.map(p=>p[0]),z=tri.map(p=>p[2]);
    return {id:owner(o.id),tri,x0:Math.min(...x),x1:Math.max(...x),z0:Math.min(...z),z1:Math.max(...z)};
  }));
  const crossings=new Set();
  let joins=0,highestStep=0,leastSeparation=Infinity;
  for(const id of ramps){
    const panels=faces.filter(f=>f.id===id);
    assert.ok(panels.length,id);
    for(const panel of panels){
      assert.ok(cross(...panel.tri)>1e-7,'Folded pavement on '+id);
      for(const other of faces){
        if(other.id===id||other.x0>panel.x1||other.x1<panel.x0||other.z0>panel.z1||other.z1<panel.z0)continue;
        const range=verticalRange(panel.tri,other.tri);
        if(!range)continue;
        const [lo,hi]=range,step=Math.max(-lo,hi),gap=Math.max(lo,-hi);
        if(step<=.055){joins++;highestStep=Math.max(highestStep,step);continue;}
        assert.ok(gap>=5,id+' and '+other.id+' intersect at '+range.join(' to ')+' m');
        leastSeparation=Math.min(leastSeparation,gap);
        crossings.add(id+'/'+other.id);
      }
    }
  }
  for(const [n,other] of [[2,'sr54-west-5'],[3,'sr54-east-4'],[4,'ramp-i5-sr54-3'],
      [5,'sr54-east-4'],[7,'ramp-sweetwater-i805-on-n'],[8,'sr54-west-5']]){
    assert.ok(crossings.has(ramps[n-1]+'/'+other),'Missing crossing on '+ramps[n-1]);
  }
  t.diagnostic(JSON.stringify({joins,highestStep,leastSeparation}));
});

test('I-805 and SR-54 columns stay clear of the lower decks including Sweetwater local access',()=>{
  const columns=objects.filter(o=>o.piece==='bridge-support'&&o.position[0]>440&&o.position[0]<1000
    &&o.position[2]>390&&o.position[2]<980);
  assert.ok(columns.length>0);
  for(const road of roads){
    const deck=landSurvey([road]);
    for(const col of columns){
      const [x,y,z]=col.position,[w,h,d]=col.size;
      const surface=deck.footprint(x,z,w+.5,d+.5,col.yaw);
      if(surface)assert.ok(surface.low>=y+h||surface.high+4.65<y,col.id+' blocks '+road.id);
    }
  }
});

test('the editor drives each I-805 and SR-54 connector from its upstream freeway to its signed outlet',t=>{
  const map=buildDrivingMap(objects),previous=map.lanes.map(()=>[]);
  const road=i=>owner(map.lanes[i].road);
  map.lanes.forEach((lane,i)=>lane.next.forEach(j=>previous[j].push(i)));
  let meters=0,worst=0;
  for(const [index,id] of ramps.entries()){
    const [from,to]=sockets[index],indices=map.lanes.flatMap((_,i)=>road(i)===id?[i]:[]);
    const entries=indices.filter(i=>previous[i].some(j=>road(j)!==id));
    assert.equal(entries.length,1,'Expected one connected inlet at '+id);
    const before=previous[entries[0]];
    assert.deepEqual(before.map(road),[from]);
    const path=[before[0],entries[0]];
    const seen=new Set();
    while(road(path.at(-1))===id){
      const last=path.at(-1),next=map.lanes[last].next;
      assert.ok(!seen.has(last),'Cycle on '+id);
      seen.add(last);
      assert.equal(next.length,1,'Missing or extra successor on '+id);
      path.push(next[0]);
    }
    assert.equal(road(path.at(-1)),to);
    assert.equal(seen.size,indices.length,'Disconnected lane on '+id);
    const points=routePoints(map,path,map.lanes[path[0]].start,map.lanes[path.at(-1)].end);
    const course=pilotCourse({points}),car=startPilot(course);
    let progress=0;
    for(let tick=0;tick<3600&&progress<course.length-1.2;tick++){
      const control=driveLane(course,car,progress);
      progress=control.metres;
      const guide=course.sample(progress);
      worst=Math.max(worst,Math.hypot(car.x-guide.x,car.z-guide.z));
      previewStep(car,control,1/30);
    }
    assert.ok(progress>=course.length-1.2,'Incomplete drive on '+id);
    meters+=course.length;
  }
  t.diagnostic(JSON.stringify({meters,worst}));
  assert.ok(worst<.4,'Preview pilot left the ramp guide by '+worst+' m');
});
