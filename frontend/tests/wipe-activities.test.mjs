import test from "node:test";
import assert from "node:assert/strict";
import { Scene } from "three";
import { clothSize, spill, wipeCup, wipeState, wipeTake } from "../previews/home-greetings/wipe-motion.mjs";
import { reservePour, cupSeat } from "../previews/home-greetings/pour-motion.mjs";
import { pourRoom } from "../previews/home-greetings/pour-room.mjs";
import { tableRadius } from "../previews/home-greetings/coffee-station.mjs";
import { expression, handTarget, partnerPose } from "../previews/home-greetings/motion.mjs";

const near=(x,y)=>assert.ok(Math.abs(x-y)<1e-8,x+" differs from "+y);
const [length,height,width]=clothSize;
function setup(){
  const root=new Scene(),room=pourRoom(root,()=>{});
  const setting=root.children[0], [,jug,cup,flow,,,pair,coaster,stand,cloth,wet]=setting.children;
  return {room,setting,jug,cup,flow,pair,coaster,stand,cloth,wet};
}

for(const role of [0,1])test((role?"Vesper":"Dorian")+" presses with the right palm, clears the rim and recovers both hands",()=>{
  const pose=t=>partnerPose("wipe",t,role);
  const hands=p=>[true,false].map(right=>handTarget(p,right,role?1.36:1.46,.58,.05));
  const rest=pose(0);
  let contact=0,previous;
  for(let i=0;i<=wipeTake.duration*60;i++){
    const t=i/60, p=pose(t), q=wipeState(t), [right,left]=hands(p);
    assert.deepEqual(p.feet,rest.feet);
    assert.ok(Object.values(expression(p)).every(v=>v>=0&&v<=1));
    assert.equal(right.wrap+left.wrap+left.extend,0);
    if(q.owner==="right"){
      contact++;
      assert.ok(right.normal[1]<-.97 && right.extend>.6);
      near(p.gap-right.palm[0],q.x+.032);
      near(right.palm[2],-q.z);
      assert.ok(left.palm[1]<.79);
    }else near(q.x,.193);
    if(previous)assert.ok(Math.hypot(q.x-previous.x,q.z-previous.z)<.006);
    previous=q;
  }
  assert.ok(contact>220);
  assert.deepEqual(hands(rest),hands(pose(wipeTake.duration)));
});

test("Press and release preserve the fitted thumb clearance at both ends of the stroke",()=>{
  // Measured downward extent of the fitted hand from the palm target.
  // An unextended thumb can pass through the cloth even when the wrist clears.
  for(const [role,depth] of [[0,.03408],[1,.03288]]){
    for(const t of [1.4,2.52,3.53,4.33,5.2]){
      const p=partnerPose("wipe",t,role);
      const right=handTarget(p,true,role?1.36:1.46,.58,.05);
      near(right.extend,.72);
      const gap=right.palm[1]-depth-(.79+height);
      assert.ok(gap>=0 && gap<.0001);
      near(right.along[1],Math.sin(role?-.147:-.186));
      near(right.normal[1],-Math.cos(role?-.147:-.186)*Math.sin(role?1.525:1.49));
    }
  }
});

test("The folded cloth stays supported and never touches the occupied coaster at any heading",()=>{
  for(let i=0;i<=wipeTake.duration*60;i++){
    const {x,z}=wipeState(i/60);
    const dx=Math.max(0,Math.abs(x-wipeCup[0])-length/2);
    const dz=Math.max(0,Math.abs(z-wipeCup[2])-width/2);
    assert.ok(Math.hypot(dx,dz)>.063);
    for(const a of [-1,1])for(const b of [-1,1]){
      const u=x+a*length/2, v=z+b*width/2;
      assert.ok(Math.hypot(u,v)<tableRadius-.007);
    }
  }
});

test("Drops disappear only under the cloth and rewind restores wet patches without refilling",()=>{
  const {room,wet,cloth,cup,coaster,stand,jug,flow}=setup();
  assert.ok(room.reserve("wipe","Dorian"));
  assert.ok(!stand.visible && !jug.visible && !flow.visible);
  assert.deepEqual(cup.position.toArray(),wipeCup);
  near(coaster.position.z,wipeCup[2]);
  let previous=spill.length;
  for(let i=0;i<=wipeTake.duration*60;i++){
    const t=i/60, q=wipeState(t);
    room.draw("wipe",t);
    near(cloth.position.y-height/2,.79);
    near(cup.children.at(-1).scale.y,.35);
    const remaining=wet.children.filter(m=>m.visible).length;
    assert.ok(remaining<=previous);
    if(remaining<previous){
      assert.equal(q.owner,"right");
      for(const {x,z,r,clearedAt} of spill.filter(drop=>drop.clearedAt===t)){
        assert.ok(Math.abs(x-cloth.position.x)+r<length/2);
        assert.ok(Math.abs(z-cloth.position.z)+r<width/2);
      }
    }
    previous=remaining;
  }
  assert.equal(previous,0);
  room.draw("wipe",2.52);
  const partial=wet.children.filter(m=>m.visible).length;
  assert.ok(partial>0 && partial<spill.length);
  room.draw("wipe",0);
  assert.ok(wet.children.every(m=>m.visible));
});

test("Missing cloth, absent spill, busy hand and simultaneous use deny the local reservation",()=>{
  const ready={cloth:true,spill:true,fill:.35,jug:false},busy=new Map();
  for(const missing of [{cloth:false},{spill:false},{seat:false},{cup:false},{busyHand:true}]){
    assert.equal(reservePour("wipe","Vesper",busy,{...ready,...missing}),null);
    assert.equal(busy.size,0);
  }
  const first=reservePour("wipe","Dorian",busy,ready);
  assert.equal(reservePour("wipe","Vesper",busy,ready),null);
  assert.equal(reservePour("tea","Vesper",busy),null);
  first.release();
  const next=reservePour("wipe","Vesper",busy,ready);
  first.release();
  assert.equal(busy.get("tea"),next);
  next.release();
});

test("Interrupt releases the setting and restores the original pour layout for another hero",()=>{
  const {room,cloth,wet,setting,coaster,stand,jug}=setup();
  for(const part of [cloth,wet]){
    setting.remove(part);
    assert.equal(room.reserve("wipe","Vesper"),null);
    setting.add(part);
  }
  const ticket=room.reserve("wipe","Vesper");
  room.draw("wipe",2.52);
  ticket.release();
  assert.ok(!setting.visible);
  assert.ok(room.reserve("tea","Dorian"));
  ticket.release();
  assert.ok(setting.visible && !cloth.visible && !wet.visible && stand.visible && jug.visible);
  near(coaster.position.x,cupSeat[0]);
  near(coaster.position.z,cupSeat[2]);
  near(setting.rotation.y,Math.PI);
});
