import test from 'node:test';
import assert from 'node:assert/strict';
import map from '../../avenlab-server/src/assets/blocks/binational_practice_colliders.json' with {type:'json'};
import nav from '../../avenlab-server/src/assets/navigation/binational_practice.json' with {type:'json'};
import {landSurvey} from '../src/worldBuilder/generation/landSurvey.ts';
import {nativeSouthBaySource} from '../src/worldBuilder/generation/southBayCorridors.ts';
import {strandTrack} from '../src/worldBuilder/generation/strandPlan.mjs';
import {strandHomeBlocks} from '../src/worldBuilder/generation/strandHomes.mjs';
import {strandScene} from '../src/worldBuilder/scene/strandGeometry.ts';

const objects=map.authored_layout.objects;
const byId=id=>objects.find(t=>t.id===id);
const bed=landSurvey(objects.filter(t=>['grass','sand','dirt'].includes(t.terrain?.surface)));
const route=objects.filter(t=>/^bay-strand-\d+$/.test(t.id));
const key='south-bay-coast-';
function rows(t){
  assert.equal(t.terrain.columns,2);
  const pts=t.terrain.points.map(p=>p.map((v,k)=>t.position[k]+v*t.size[k]));
  return pts.filter((_,i)=>!(i%2)).map((a,j)=>{
    const b=pts[j*2+1];
    return {center:a.map((x,k)=>(x+b[k])/2),width:Math.hypot(a[0]-b[0],a[2]-b[2])};
  });
}

test('the installed Strand and the two freeways have equal spacing across Sweetwater',()=>{
  const z=900;
  function at(path){
    const i=path.findIndex((p,j)=>j>0&&(p[2]>z)!==(path[j-1][2]>z));
    if(i<1)return;
    const a=path[i-1],b=path[i];
    return a[0]+(b[0]-a[0])*(z-a[2])/(b[2]-a[2]);
  }
  const roads=nativeSouthBaySource().roads;
  function freeway(name){
    const xs=roads.filter(r=>r.id.startsWith(name)).map(r=>at(r.rows)).filter(Number.isFinite);
    assert.equal(xs.length,2);
    return (xs[0]+xs[1])/2;
  }
  const s=at(route.flatMap(t=>rows(t).map(r=>r.center))),a=freeway('i5-'),b=freeway('i805-');
  assert.ok(a-s>485 && Math.abs((a-s)-(b-a))<2);
  assert.ok(bed(s,z)>.75 && bed((a+s)/2,z)<0);
});

test('continuous 3.8 m bikeway meets the village and Palm without adding motor lanes',()=>{
  const track=strandTrack(),patches=objects.filter(t=>t.id.startsWith(key+'bayshore-'));
  let next=0;
  for(const t of patches){
    assert.ok(t.solid);
    const start=Number(t.id.split('-').at(-1)),segments=rows(t);
    assert.equal(start,next);
    for(const [i,{center,width}] of segments.entries()){
      assert.ok(Math.abs(width-3.8)<.002);
      center.forEach((v,k)=>assert.ok(Math.abs(v-track[start+i][k])<.001));
    }
    next+=segments.length-1;
  }
  assert.equal(next,track.length-1);
  const [x,y,z]=track[0];
  assert.ok(Math.abs(landSurvey(route)(x,z)-y)<.06);
  const t=byId('bin-ib-palm-9'),[u,h,v]=track.at(-1),a=t.yaw*Math.PI/180;
  const dx=u-t.position[0],dz=v-t.position[2],along=dx*Math.cos(a)-dz*Math.sin(a);
  assert.ok(Math.abs(along)<t.size[0]/2 && Math.abs(dx*Math.sin(a)+dz*Math.cos(a))<t.size[2]/2);
  const p=t.parts[0],top=t.position[1]+t.size[1]*(p.position[1]+p.size[1]/2+p.rise*along/t.size[0]);
  assert.ok(Math.abs(top-h)<.06);
  assert.ok(!nav.lanes.some(l=>l.road.startsWith(key+'bayshore-')));
});

test('all three Cays streets have local routes both ways, dry lots and open water between piers',()=>{
  const stops=['bay-strand-0','bin-ib-palm-9',...[0,1,2].map(i=>key+'cays-quay-'+i)];
  for(const stop of stops){
    const seen=new Set(nav.lanes.flatMap((l,i)=>l.road===stop?[i]:[]));
    for(const i of seen)for(const j of nav.lanes[i].next){
      if(/^(bay-strand-|south-bay-coast-cays-|bin-ib-palm-9$)/.test(nav.lanes[j].road))seen.add(j);
    }
    const reachable=new Set([...seen].map(i=>nav.lanes[i].road));
    for(const to of stops)assert.ok(reachable.has(to),stop+' to '+to);
  }
  const homes=strandHomeBlocks();
  assert.equal(homes.length,36);
  for(const [i,{x,z}] of homes.entries()){
    const o=byId(key+'villa-'+i);
    assert.ok(o.solid && Math.hypot(o.position[0]-x,o.position[2]-z)<.001);
    assert.ok(bed(x,z)>=1);
  }
  for(const mid of [1287.5,1382.5])for(let x=40;x<175;x+=3)for(const d of [-7,0,7]){
    assert.ok(bed(x,mid+d)<-1,'clear water at '+[x,mid+d]);
  }
});

test('Strand detail follows loaded parts, camera distance and disposal',()=>{
  const v=strandScene(objects),eye={x:70,y:6,z:1335};
  assert.equal(v.root.children.length,6);
  const cays=v.root.getObjectByName('cays');
  const count=()=>cays.children.filter(m=>m.visible).reduce((s,m)=>s+(m.count??m.geometry.drawRange.count/3),0);
  v.update(eye,900,true);
  const fast=count();
  v.update(eye,900,false);
  assert.ok(fast>36 && count()>fast);
  v.update({x:4000,y:5,z:2000},500,false);
  assert.ok(v.root.children.every(g=>!g.visible));
  let disposed=0;
  for(const m of cays.children)m.geometry.addEventListener('dispose',()=>disposed++);
  v.dispose();
  assert.equal(disposed,3);
  const single=strandScene([byId(key+'strand-picnic-0')]);
  assert.deepEqual(single.root.children.map(g=>g.name),['shore-park']);
  single.dispose();
});
