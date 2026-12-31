import test from "node:test";
import assert from "node:assert/strict";
import { Scene } from "three";
import { refillTake, refillState, guestSeat, reservePour } from "../previews/home-greetings/pour-motion.mjs";
import { pourRoom } from "../previews/home-greetings/pour-room.mjs";
import { partnerPose, handTarget, expression } from "../previews/home-greetings/motion.mjs";

const ask=refillTake(), yes=refillTake("accept"), no=refillTake("decline");
const pose=(take,t,role)=>partnerPose("refill",t,role,false,take);
const hands=p=>[true,false].map(right=>handTarget(p,right,p.role?1.36:1.46,.58,.05));
const near=(x,y)=>assert.ok(Math.abs(x-y)<1e-8,x+" differs from "+y);

function setup(){
  const scene=new Scene(),room=pourRoom(scene,()=>{});
  const setting=scene.children[0], [table,jug,cup,flow,,,pair]=setting.children;
  const ticket=room.reserve("refill","Dorian");
  assert.ok(ticket);
  return {room,ticket,setting,table,jug,cup,flow,pair,drink:cup.children.at(-1)};
}

test("Refill needs a free pair of seats, the existing low cup and jug",()=>{
  const busy=new Map(),ready={fill:.22,guest:true};
  for(const item of ["seat","guest","jug","cup"])
    assert.equal(reservePour("refill","Dorian",busy,{...ready,[item]:false}),null);
  for(const fill of [0,.78,1])
    assert.equal(reservePour("refill","Dorian",busy,{...ready,fill}),null);
  assert.equal(reservePour("refill","Vesper",busy,ready),null);
  const occupied=reservePour("tea","Vesper",busy);
  assert.equal(reservePour("refill","Dorian",busy,ready),null);
  occupied.release();
  assert.ok(reservePour("refill","Dorian",busy,ready));
});

test("Only one reply at the pause, with items and level rechecked",()=>{
  const {ticket,cup,jug,setting,pair,drink}=setup();
  const choose=(t=ask.duration,reply="accept")=>ticket.answer(ask,t,reply);
  assert.equal(choose(ask.duration-.01),null);
  assert.equal(choose(ask.duration+.01),null);
  assert.equal(choose(ask.duration,"pass"),null);
  assert.throws(()=>refillTake("pass"),RangeError);
  for(const item of [cup,jug,pair]){
    setting.remove(item);
    assert.equal(choose(),null);
    setting.add(item);
  }
  drink.scale.y=.78;
  assert.equal(choose(),null);
  drink.scale.y=.22;
  assert.deepEqual(choose(),yes);
  assert.equal(choose(ask.duration,"decline"),null);
});

for(const take of [yes,no])test(take.reply+" starts at the offer pose and returns both seated actors to rest",()=>{
  for(const role of [0,1]){
    const initial=pose(take,0,role);
    for(const t of [0,.87,ask.duration]){
      const a=pose(ask,t,role), b=pose(take,t,role);
      assert.deepEqual(hands(a),hands(b));
      assert.deepEqual(expression(a),expression(b));
    }
    assert.deepEqual(hands(initial),hands(pose(take,take.duration,role)));
    for(let i=0;i<=Math.ceil(take.duration*60);i++){
      const t=i/60,p=pose(take,t,role),q=refillState(take,t);
      assert.deepEqual(p.feet,initial.feet);
      assert.ok(Object.values(expression(p)).every(v=>v>=0 && v<=1));
      const [right,left]=hands(p);
      assert.equal(left.wrap,0);
      if(role || take===no || !q.pouring)assert.equal(p.grip,0);
      if(!role && q.lift>0){
        assert.equal(p.grip,1);
        assert.equal(right.wrap,1);
        const [x,y,z,a]=q.jug;
        assert.deepEqual(p.cup,[-x,y,-z,-a]);
      }
    }
  }
});

test("No thanks raises the guest palm and leaves the same drink and jug untouched",()=>{
  const {ticket,room,jug,cup,flow,drink}=setup();
  assert.deepEqual(ticket.answer(ask,ask.duration,"decline"),no);
  assert.equal(pose(no,2.8,1).gesture,1);
  assert.equal(pose(yes,2.8,1).gesture,0);
  assert.ok(pose(yes,2.6,1).nod>0);
  const rest=jug.position.clone();
  for(let t=0;t<=no.duration;t+=1/60){
    room.draw("refill",t,no);
    assert.deepEqual(cup.position.toArray(),guestSeat);
    assert.deepEqual(jug.position,rest);
    assert.equal(flow.visible,false);
    near(drink.scale.y,.22);
  }
});

test("Accept only adds tea to the fixed guest cup while the stream is over its opening",()=>{
  const {room,setting,cup,flow,drink,pair,table}=setup();
  const objects=setting.children.slice();
  assert.ok(pair.visible && !table.visible);
  let previous=.22,frames=0;
  for(let i=0;i<=Math.ceil(yes.duration*60);i++){
    const t=i/60,q=refillState(yes,t);
    room.draw("refill",t,yes);
    assert.deepEqual(cup.position.toArray(),guestSeat);
    near(drink.scale.y,q.fill);
    assert.ok(q.fill>=previous);
    if(flow.visible){
      frames++;
      assert.equal(q.owner,"right");
      near(flow.position.x,guestSeat[0]);
      near(flow.position.z,guestSeat[2]);
      near(flow.position.y-flow.scale.y/2,q.surface);
      assert.ok(q.outlet[1]>guestSeat[1]+.092 && q.fill>previous);
    }else if(q.fill>previous)assert.equal(q.progress,1);
    previous=q.fill;
  }
  near(previous,.78);
  assert.ok(frames>90);
  assert.equal(setting.children.length,objects.length);
  objects.forEach((obj,i)=>assert.equal(setting.children[i],obj));
});

test("Interrupt mid-stream releases both seats, cancels stale answers and resets the cup on replay",()=>{
  const {room,ticket,setting,flow,drink,table,pair,cup}=setup();
  room.draw("refill",7.94,yes);
  assert.ok(flow.visible);
  assert.equal(room.reserve("tea","Vesper"),null);
  ticket.release();
  assert.ok(!flow.visible && !setting.visible);
  const next=room.reserve("refill","Dorian");
  assert.equal(ticket.answer(ask,ask.duration,"accept"),null);
  ticket.release();
  assert.ok(setting.visible);
  near(drink.scale.y,.22);
  room.draw("refill",yes.duration,yes);
  room.draw("refill",ask.duration,ask);
  near(drink.scale.y,.22);
  next.release();
  assert.ok(room.reserve("tea","Vesper"));
  assert.ok(table.visible && !pair.visible);
  assert.equal(cup.position.x,.047);
  assert.equal(drink.visible,false);
});
