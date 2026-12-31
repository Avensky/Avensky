import test from 'node:test';
import assert from 'node:assert/strict';
import {SkidTrail} from '../src/vehicles/effects/skidTrail.ts';
const contact=(x=0,intensity=.8)=>[x,0,0,0,1,0,intensity];
test('a moving grounded skid draws only between valid consecutive contact points',()=>{
 const trail=new SkidTrail();assert.equal(trail.sample(contact(),true,0),null);
 const mark=trail.sample(contact(.3),true,.05);assert.deepEqual(mark.from,[0,0,0]);assert.deepEqual(mark.to,[.3,0,0]);assert.equal(mark.intensity,.8);
 assert.equal(trail.sample(contact(.31),true,.06),null);
});
test('airborne, lost grip, invalid normals, gaps and teleports break trails',()=>{
 for(const interrupt of [t=>t.sample(null,false,.1),t=>t.sample(contact(.3,0),true,.1),t=>t.sample([0,0,0,0,-1,0,.9],true,.1),t=>t.sample([NaN,0,0,0,1,0,.9],true,.1),t=>t.sample(contact(40),true,.1)]){
  const trail=new SkidTrail();trail.sample(contact(),true,0);interrupt(trail);
  assert.equal(trail.sample(contact(.6),true,.2),null);
 }
});
test('sloped road marks retain the contact normal and stationary burnouts cannot fill the pool each frame',()=>{
 const trail=new SkidTrail(),n=[0,.9805807,-.1961161];
 const a=[0,0,0,...n,.9],b=[0,.06,.3,...n,.9];trail.sample(a,true,0);
 const mark=trail.sample(b,true,.05);assert(mark);assert(Math.abs(mark.normal[2]+.1961161)<.00001);
 for(let i=1;i<5;i++)assert.equal(trail.sample(b,true,.05+i*.03),null);
});

test('a stale interval starts a new trail instead of connecting across the gap',()=>{
 const trail=new SkidTrail();trail.sample(contact(),true,0);assert.equal(trail.sample(contact(.3),true,1),null);
 assert.deepEqual(trail.sample(contact(.6),true,1.1).from,[.3,0,0]);
});

test('a traction intervention alone leaves the skid lamp off and light marks stay faint', async () => {
 const { ClusterFlags, clusterFlag } = await import('../src/store/telemetry/clusterMasks.ts');
 assert.equal(clusterFlag(1 << 10, ClusterFlags.SKID_ACTIVE), false);
 assert.equal(clusterFlag(1 << 13, ClusterFlags.SKID_ACTIVE), true);
 const trail = new SkidTrail();
 trail.sample(contact(0,.15),true,0);
 assert.equal(trail.sample(contact(.25,.15),true,.05).intensity,.15);
});

test('a stale pose cannot paint after grip returns or another wheel starts sliding',async()=>{
 const {currentSkid}=await import('../src/vehicles/effects/skidTrail.ts');
 const old={id:'rl',grounded:true,tire_contact:contact(.4)};
 const other={...old,id:'rr'};
 assert.equal(currentSkid(1<<10,[old],old),null);
 assert.equal(currentSkid(1<<13,[other,{...old,tire_contact:null}],old),null);
 assert.equal(currentSkid(1<<13,[{...old,grounded:false}],old),null);
 assert.equal(currentSkid(1<<13,[old],old),old.tire_contact);
});

test('ordinary scrub never paints and rubber needs distinct receipts, then stops on grip',()=>{
 const trail=new SkidTrail();
 for(let i=0;i<300;i++)assert.equal(trail.rubber(contact(i*.25,.2),i/60,i*16),null);
 for(let i=0;i<10;i++)assert.equal(trail.rubber(contact(i*.2,.9),6+i/120,6000),null);
 assert.equal(trail.rubber(contact(2,.8),6.1,6100),null);
 assert.ok(trail.rubber(contact(2.4,.7),6.15,6150));
 assert.ok(trail.rubber(contact(2.7,.25),6.2,6200));
 assert.equal(trail.rubber(contact(3,.18),6.25,6250),null);
 assert.equal(trail.rubber(contact(3.3,.9),6.3,6300),null);
});

test('fading live slip stops stale rubber without advancing the interpolated contact',async()=>{
 const {currentSkid}=await import('../src/vehicles/effects/skidTrail.ts');
 const trail=new SkidTrail();
 function frame(x,ms,strength,poseStrength=.8){
  const pose={id:'rl',grounded:true,tire_contact:contact(x,poseStrength)};
  const live={...pose,tire_contact:contact(x+2,strength)};
  const sample=currentSkid(1<<13,[live],pose);
  assert.equal(sample[0],x);
  assert.equal(pose.tire_contact[6],poseStrength);
  assert.equal(live.tire_contact[6],strength);
  return trail.rubber(sample,ms/1000,ms);
 }
 assert.equal(frame(0,0,.8),null);
 assert.equal(frame(.3,50,.8),null);
 assert.ok(frame(.6,100,.8));
 assert.equal(frame(.9,150,.18),null);
 assert.equal(frame(1.2,200,.3),null);
 assert.equal(frame(1.5,250,.8),null);
 assert.equal(frame(1.8,300,.8),null);
 const mark=frame(2.1,350,.4);
 assert.deepEqual(mark.from,[1.8,0,0]);
 assert.equal(mark.intensity,(.8+.4)/2);
 assert.equal(frame(2.4,400,.9,.15),null);
});
