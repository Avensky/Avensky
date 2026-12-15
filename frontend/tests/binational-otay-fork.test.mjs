import assert from 'node:assert/strict';
import test from 'node:test';
import installed from '../../avenlab-server/src/assets/blocks/binational_practice_colliders.json' with {type:'json'};
import {buildDrivingMap, laneTurn} from '../src/navigation/lanes/drivingLanes.ts';
import {southBayNavigationSection} from '../src/navigation/lanes/southBayNavigation.ts';
import {landSurvey} from '../src/worldBuilder/generation/landSurvey.ts';

const objects=installed.authored_layout.objects;
const id=lane=>southBayNavigationSection(lane.road)?.roadId??lane.road;
const own=lane=>lane.road.startsWith('south-bay-otay-');
const area=objects.filter(o=>o.position[0]+o.size[0]/2>=1200&&o.position[0]-o.size[0]/2<=1880
  &&o.position[2]+o.size[2]/2>=1600&&o.position[2]-o.size[2]/2<=2360);
const {lanes}=buildDrivingMap(area);
const decks=area.filter(o=>o.terrain?.traffic).map(o=>({o,height:landSurvey([o])}));
const approach='i805-south-11',through='otay-i5-south',east='otay-905-east',west='otay-905-west';

test('all four I-805 south lanes continue and only the outer eastbound lane can take the west slip',()=>{
  const incoming=new Set(),transfers=[];
  for(const [i,a] of lanes.entries()){
    if(own(a)||id(a)===approach)assert.ok(a.next.length,'No successor for '+a.road);
    for(const j of a.next){
      const b=lanes[j];
      if(own(b))incoming.add(j);
      if(!(own(a)||own(b))||id(a)===id(b))continue;
      transfers.push([id(a),id(b)]);
      if(own(b)&&id(a)===approach)assert.equal(a.next.length,1);
      if(id(b).startsWith('bi-')){
        const sign=id(b)==='bi-sr905-0'?-1:1;
        assert.ok(sign*(b.end.x-b.start.x)>0,'Wrong direction at '+i+' → '+j);
      }
    }
  }
  for(const [i,lane] of lanes.entries())if(own(lane))assert.ok(incoming.has(i),'Unreachable '+i);
  assert.deepEqual(transfers.sort(),[
    [approach,through],[approach,through],[approach,east],[approach,east],
    [through,'bi-i5-0-0'],[through,'bi-i5-0-0'],
    [east,'bi-sr905-2'],[east,'bi-sr905-2'],[east,west],[west,'bi-sr905-0'],
  ].sort());
  const approachExits=lanes.filter(a=>id(a)===approach&&a.next.some(j=>own(lanes[j])));
  assert.deepEqual(approachExits.map(a=>id(lanes[a.next[0]])),[through,through,east,east]);
  const branch=lanes.find(a=>id(a)===east&&a.next.some(j=>id(lanes[j])===west));
  const pair=lanes.filter(a=>a.from===branch.from&&a.to===branch.to&&id(a)===east);
  assert.equal(pair.length,2);
  assert.equal(pair[1],branch);
});

test('approach, split and receiving lane changes stay on their decks and keep the crossings separate',t=>{
  const ground=landSurvey(area.filter(o=>o.id.startsWith('binational-land-')));
  const crossed=new Set();
  let samples=0,maxError=0,minClearance=Infinity;
  function span(a,b){
    const dx=b.x-a.x,dz=b.z-a.z,d=Math.hypot(dx,dz),steps=Math.ceil(d);
    if(!steps)return;
    for(let k=0;k<=steps;k++){
      const u=k/steps,y=a.y+u*(b.y-a.y);
      for(const lateral of [0,-.92,.92]){
        const x=a.x+u*dx-lateral*dz/d,z=a.z+u*dz+lateral*dx/d;
        let error=Infinity;
        for(const {o,height} of decks){
          const h=height(x,z);
          if(h===undefined)continue;
          const delta=Math.abs(h-y);
          error=Math.min(error,delta);
          if(delta>.1){
            assert.ok(delta>6,'Narrow crossing above '+o.id+' at '+[x,z]);
            minClearance=Math.min(minClearance,delta);
            crossed.add(o.id);
          }
        }
        assert.ok(error<(lateral?.06:.03),'Pavement error '+error+' at '+[x,y,z]);
        assert.ok((ground(x,z)??-Infinity)<y-.2,'Exposed terrain at '+[x,y,z]);
        if(!lateral)maxError=Math.max(maxError,error);
        samples++;
      }
    }
  }
  for(const a of lanes){
    if(own(a))span(a.start,a.end);
    for(const j of a.next){
      const b=lanes[j];
      if(!own(a)&&!own(b))continue;
      let p=a.end;
      for(const q of laneTurn(a,b)){span(p,q);p=q;}
    }
  }
  for(const id of ['bi-i5-0-0','bi-sr905-0','bi-sr905-1'])assert.ok(crossed.has(id),id);
  assert.ok(samples>15000);
  for(const pier of area.filter(o=>o.id.startsWith('south-bay-otay-')&&o.piece==='bridge-support')){
    const [x,y,z]=pier.position;
    assert.ok(y<=ground(x,z));
    for(const {o,height} of decks){
      const owner=southBayNavigationSection(o.id)?.roadId;
      if(owner&&pier.id.startsWith('south-bay-'+owner+'-pier-'))continue;
      const box=height.footprint(x,z,pier.size[0]+2,pier.size[2]+2,0);
      if(box)assert.ok(box.low>y+pier.size[1]+6,pier.id+' contacts '+o.id);
    }
  }
  t.diagnostic(JSON.stringify({samples,maxError,minClearance}));
});
