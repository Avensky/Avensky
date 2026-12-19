import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { landSurvey } from '../src/worldBuilder/generation/landSurvey.ts';
import { strandParks } from '../src/worldBuilder/generation/strandParks.mjs';

const map=new URL('../../avenlab-server/src/assets/blocks/binational_practice_colliders.json',import.meta.url);
const {objects}=JSON.parse(readFileSync(map)).authored_layout;
const parts=strandParks();
const all=name=>parts.filter(p=>p.part===name);
const select=prefix=>landSurvey(objects.filter(o=>o.id.startsWith('south-bay-coast-'+prefix)));
const parks=landSurvey(objects.filter(o=>/^south-bay-coast-strand-(park|picnic)-/.test(o.id)));
const trail=select('bayshore-');

test('both Strand parks retain dry footprints at every scenery tier',()=>{
  assert.deepEqual(strandParks(),parts);
  assert.ok(parts.length<4000);
  assert.ok(parts.filter(p=>p.detail===0).length<2000);
  for(const p of parts){
    assert.equal(p.group,'parks');
    assert.match(p.color,/^#[a-f0-9]{6}$/);
    assert.ok([0,1,2].includes(p.detail));
    if(p.points){
      const [a,b,c]=p.points;
      const ab=b.map((v,i)=>v-a[i]),ac=c.map((v,i)=>v-a[i]);
      assert.ok(Math.hypot(...ab.map((v,i)=>v*ac[(i+1)%3]-ac[i]*ab[(i+1)%3]))>.0001);
      for(const q of p.points)assert.ok(q.every(Number.isFinite));
    }else{
      assert.ok(p.position.every(Number.isFinite)&&p.size.every(v=>Number.isFinite(v)&&v>0));
      const [x,,z]=p.position,[w,,d]=p.size;
      for(const dx of [-.5,.5])for(const dz of [-.5,.5])
        assert.ok(Math.abs(parks(x+dx*w,z+dz*d)-1.04)<.001,'Off the lawn at '+[x,z]);
    }
  }
  assert.equal(all('playing-field').length,1);
  assert.equal(all('crossbar').length,2);
  assert.equal(all('tennis').length,2);
  assert.equal(all('playground').length,1);
  assert.ok(all('picnic-pad').filter(p=>p.position[2]<1100).length>=3);
  assert.ok(all('parasol').length>0&&all('palm').length>12);
});

test('four walk entrances meet the installed bikeway without covering the travel lane',()=>{
  const joints=all('trail-join');
  assert.equal(joints.length,8);
  for(let i=0;i<joints.length;i+=2){
    const a=joints[i].points[0],b=joints[i+1].points[2];
    assert.ok(Math.abs(b[2]-a[2])>=2.2);
    for(const [x,y,z] of [a,b]){
      // Straddle the edge by 5 mm for roundoff in the layout export.
      assert.ok(Math.abs(trail(x-.005,z)-y)<.001);
      assert.equal(trail(x+.005,z),undefined);
    }
  }
  for(const p of [...all('palm'),...all('shade-tree'),...all('bench')]){
    const [x,,z]=p.position;
    for(const k of [-1,0,1])assert.equal(trail(x+k,z),undefined);
  }
});

test('parking leaves twenty open stalls with a continuous causeway entrance',()=>{
  const lane=select('cays-causeway'),[lot]=all('parking');
  const [x,y,z]=lot.position,[w,h,d]=lot.size;
  const marks=all('stall-line');
  assert.equal(marks.length-1,20);
  for(let i=1;i<marks.length;i++)assert.ok(marks[i].position[2]-marks[i-1].position[2]>2.7);
  const [a,b,c]=all('entry')[0].points;
  assert.ok(c[0]-b[0]>6);
  assert.ok(Math.abs(lane(a[0],a[2]-.002)-a[1])<.001);
  assert.equal(b[2],z-d/2);
  assert.ok(Math.abs(y+h/2-b[1])<.001);
  for(const p of parts){
    if(!p.position||p===lot||p.position[1]+p.size[1]/2<1.36)continue;
    const [u,,v]=p.position;
    assert.ok(Math.abs(x-u)>=(w+p.size[0])/2||Math.abs(z-v)>=(d+p.size[2])/2,'Blocked parking '+p.part);
  }
});
