import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import {sweetwaterPort} from '../src/worldBuilder/generation/sweetwaterPort.mjs';
import {landSurvey} from '../src/worldBuilder/generation/landSurvey.ts';
import {bayFleet,bayPose} from '../src/world/southBayFleet.ts';

const map=new URL('../../avenlab-server/src/assets/blocks/binational_practice_colliders.json',import.meta.url);
const {objects}=JSON.parse(readFileSync(map,'utf8')).authored_layout;
const bed=landSurvey(objects.filter(o=>['grass','dirt','sand'].includes(o.terrain?.surface)));
const pieces=sweetwaterPort(), marina=pieces.filter(p=>p.group==='marina');
const count=kind=>pieces.filter(p=>p.part===kind).length;
function corners(p) {
  if(p.shape==='triangle')return p.points;
  const [x,y,z]=p.position,[w,,d]=p.size,c=Math.cos(p.yaw),s=Math.sin(p.yaw);
  return [[-1,-1],[1,-1],[1,1],[-1,1]].map(([u,v])=>[x+(u*w*c+v*d*s)/2,y,z+(v*d*c-u*w*s)/2]);
}

test('the terminal has repeatable, bounded instance batches at every detail tier',()=>{
  assert.deepEqual(sweetwaterPort(),pieces);
  assert.ok(pieces.length<5200&&pieces.filter(p=>p.detail===0).length<1550);
  assert.ok(count('staged-car')>110 && count('railcar')>=4 && count('warehouse')>=2);
  assert.ok(count('freight-box')>=12 && count('service-road')===1);
  for(const p of pieces){
    assert.ok([0,1,2].includes(p.detail));
    assert.match(p.color,/^#[0-9a-f]{6}$/);
    if(p.shape==='triangle') {
      assert.equal(p.points.length,3);
      assert.ok(p.points.flat().every(Number.isFinite));
    }else{
      assert.ok(p.size.every(v=>Number.isFinite(v)&&v>0));
      assert.ok(p.position.every(Number.isFinite)&&Number.isFinite(p.yaw));
    }
  }
});

test('the yard fits the installed quay, leaving a clear access lane and a graded bend to the club',()=>{
  let sections=0;
  const pier=objects.find(o=>o.id==='south-bay-pier-ramp-i5-sr54-2-188');
  assert.ok(pier);
  const [px,,pz]=pier.position;
  for(const p of pieces){
    if(p.group==='marina')continue;
    if(p.group==='terminal'&&p.shape==='triangle'){
      if(!p.detail)sections++;
      // Sample each side, including the diagonal through the turn.
      for(let i=0;i<3;i++)for(let j=0;j<=10;j++){
        const a=p.points[i],b=p.points[(i+1)%3];
        const [x,y,z]=a.map((v,k)=>v+(b[k]-v)*j/10);
        const lift=y-bed(x,z);
        assert.ok(lift>0&&lift<.11,'Access paint leaves the ground '+[x,y,z,lift]);
        assert.ok(Math.hypot(x-px,z-pz)>Math.hypot(pier.size[0],pier.size[2])/2,'Pier in access lane');
      }
      continue;
    }
    for(const [x,,z] of corners(p)){
      assert.ok(Math.abs(bed(x,z)-1.15)<.01,'Yard feature outside terminal '+[x,z]);
      if(p.shape!=='triangle' && p.position[1]+p.size[1]/2>1.25)
        assert.ok(x<229||x>238,'Object on the service road '+[x,z]);
    }
  }
  assert.ok(sections>=90);
});

test('six mooring rows preserve the six playable slips, bridge support and the route out to sea',()=>{
  const prefix='south-bay-club-marshlight-';
  const existing=objects.filter(o=>o.id.startsWith(prefix+'berth-'));
  assert.equal(existing.length,6);
  const obstructions=objects.filter(o=>o.id.startsWith(prefix+'finger-')||
    o.id.startsWith(prefix+'berth-')||o.id==='south-bay-pier-ramp-i5-sr54-4-185');
  assert.equal(obstructions.length,13);
  assert.ok(count('moored-hull')>=36 && count('finger')>=16);
  const rows=[832,840,853,862,884,893];
  for(const z of rows)assert.ok(marina.filter(p=>p.part==='moored-hull'&&Math.abs(p.position[2]-z)<2).length>=3);
  for(const p of marina){
    const outline=corners(p);
    for(const [x,,z] of outline){
      assert.ok(x>=218&&x<249&&z>=827&&z<898,'Moored decoration outside the basin');
      assert.ok(bed(x,z)<0,'Dry patch under mooring '+[x,z]);
    }
    for(const o of obstructions){
      const [x,,z]=o.position,[w,,d]=o.size,theta=o.yaw*Math.PI/180,c=Math.cos(theta),s=Math.sin(theta);
      // Test the world axes too. A slim boat and a skew bridge pier
      // can be separate along X while both pier-axis intervals overlap.
      const ex=(w*Math.abs(c)+d*Math.abs(s))/2,ez=(w*Math.abs(s)+d*Math.abs(c))/2;
      if(outline.every(q=>q[0]>x+ex)||outline.every(q=>q[0]<x-ex)||
        outline.every(q=>q[2]>z+ez)||outline.every(q=>q[2]<z-ez))continue;
      const local=outline.map(([u,,v])=>[(u-x)*c-(v-z)*s,(v-z)*c+(u-x)*s]);
      assert.ok(local.every(q=>q[0]>w/2)||local.every(q=>q[0]<-w/2)||
        local.every(q=>q[1]>d/2)||local.every(q=>q[1]<-d/2),'Occupation of '+o.id);
    }
  }
  for(const route of bayFleet){
    const ship=objects.find(o=>o.id===route.id);
    const radius=Math.hypot(ship.size[0],ship.size[2])/2;
    for(let i=0;i<720;i++){
      const {x,z}=bayPose(route,i*.25);
      const dx=Math.max(0,218-x,x-249), dz=Math.max(0,827-z,z-898);
      assert.ok(Math.hypot(dx,dz)>radius,'Moving fleet enters slips');
    }
  }
});
