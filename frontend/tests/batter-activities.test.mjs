import test from "node:test";
import assert from "node:assert/strict";
import { Box3, Scene, Vector3 } from "three";
import { batterState, batterTake, bowl, whiskLength } from "../previews/home-greetings/batter-motion.mjs";
import { batterRoom } from "../previews/home-greetings/batter-room.mjs";
import { measureRoom } from "../previews/home-greetings/measure-room.mjs";
import { produceRoom } from "../previews/home-greetings/produce-room.mjs";
import { partnerPose, handTarget, expression } from "../previews/home-greetings/motion.mjs";
import { suite } from "../previews/home-greetings/joint-audit.mjs";

const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-6,a+" differs from "+b);
function setup(locks=new Map()){
  const scene=new Scene(),room=batterRoom(scene,locks),root=scene.children[0];
  return {scene,room,root,locks,item:name=>root.getObjectByName(name)};
}

test("Mix batter audits both solo heroes and clamps playback",()=>{
  const jobs=suite({batter:batterTake});
  assert.deepEqual(jobs.map(j=>j.label),["Mix batter · Vesper","Mix batter · Dorian"]);
  assert.deepEqual(batterState(-5),batterState(0));
  assert.deepEqual(batterState(100),batterState(9));
});

for(const [role,hero] of ["Dorian","Vesper"].entries()){
  test(hero+" braces first, completes four turns inside the bowl and releases in order",()=>{
    const {room,item,root}=setup(),ticket=room.reserve(hero),sign=role?-1:1;
    const pose=t=>partnerPose("batter",t,role);
    const hand=(p,right)=>handTarget(p,right,role?1.36:1.46,.58,.05);
    const owners=[],tip=new Box3(),whisk=item("whisk"),brace=item("brace");
    const fixed=brace.position.clone(),at=new Vector3();
    let last,angle=0;
    for(let i=0;i<=540;i++){
      const t=i/60,p=pose(t),q=p.batter,{left,right}=q;
      assert.ok(ticket.draw(t));
      root.updateMatrixWorld(true);
      assert.ok(fixed.equals(brace.position));
      whisk.getWorldPosition(at);
      near(at.x,right.x*sign);
      near(at.z,right.z*sign);
      near(at.y,right.y);
      if(last)assert.ok(last.distanceTo(at)<.009);
      last=at.clone();
      assert.ok(q.angle>=angle);
      angle=q.angle;
      if(owners.at(-1)!==right.owner)owners.push(right.owner);
      if(right.owner==="right"){
        assert.equal(right.grip,1);
        assert.equal(left.grip,1);
      }else near(right.y-whiskLength,bowl.floor);
      if(right.grip>0)assert.equal(left.grip,1);
      for(const [isRight,target] of [[true,right],[false,left]]){
        if(target.grip!==1)continue;
        const key=hand(p,isRight),[x,y,z]=key.palm;
        assert.equal(key.wrap,1);
        near(Math.hypot(x-target.x,z-target.z),role?.06074:isRight?.06622:.067585);
        near(y,target.y);
      }
      // The bowl's minimum inner radius is 91 mm. Include the outermost
      // wire and check the real mesh at both parked and moving samples.
      assert.ok(Math.hypot(right.x-bowl.x,right.z-bowl.z)+.033<.091);
      if(i%6===0){
        tip.setFromObject(whisk,true);
        near(tip.min.y,right.y-whiskLength);
        assert.ok(tip.min.y>=bowl.floor-1e-6);
        assert.ok(tip.min.y<bowl.floor+.055);
      }
      assert.deepEqual(p.feet,[[0,0,0],[0,0,0]]);
      assert.ok(Object.values(expression(p)).every(v=>v>=0 && v<=1));
    }
    near(angle,8*Math.PI);
    assert.deepEqual(owners,["bowl","right","bowl"]);
    for(const right of [false,true])assert.deepEqual(hand(pose(0),right),hand(pose(9),right));
    ticket.release();
  });
}

test("Ingredient colour, ripple and whisk rewind exactly and reset on interrupt",()=>{
  const {room,item}=setup(),ticket=room.reserve("Dorian");
  function sample(){
    return [item("batter").material.color.getHex(),item("cocoa").parent.scale.x,
      item("ripple").scale.z,...item("whisk").position.toArray()];
  }
  const start=sample();
  ticket.draw(4.15);
  const mixing=sample();
  assert.notEqual(start[0],mixing[0]);
  assert.ok(mixing[2]>start[2]);
  ticket.draw(9);
  assert.equal(sample()[0],0x96502c);
  assert.ok(sample()[1]<mixing[1]);
  ticket.draw(4.15);
  assert.deepEqual(sample(),mixing);
  ticket.release();
  assert.deepEqual(sample(),start);
});

test("Busy hands, unavailable bowl parts and occupied items deny the entire action",()=>{
  for(const key of ["island","board","bowl","whisk","batter"]){
    const {room,item,locks}=setup();
    locks.set(key,"other");
    assert.equal(room.reserve("Dorian"),null);
    assert.deepEqual([...locks],[[key,"other"]]);
    locks.clear();
    item(key).removeFromParent();
    assert.equal(room.reserve("Vesper"),null);
    assert.equal(locks.size,0);
  }
  for(const key of ["leftBusy","rightBusy"])assert.equal(setup().room.reserve("Dorian",{[key]:true}),null);
});

test("Displacement, missing grip and transferred ownership cancel without clearing foreign claims",()=>{
  for(const key of ["bowl","whisk","brace","claim"]){
    const {room,item,locks,root}=setup(),ticket=room.reserve("Vesper");
    ticket.draw(4);
    if(key==="claim")locks.set("whisk","other");
    else if(key==="brace")item(key).visible=false;
    else item(key).position.z+=.1;
    assert.equal(ticket.draw(4.1),false);
    assert.equal(root.visible,false);
    assert.deepEqual([...locks],key==="claim"?[["whisk","other"]]:[]);
  }
});

test("A new obstacle stops the stroke from all four headings",()=>{
  for(const yaw of [0,Math.PI/2,Math.PI,3*Math.PI/2]){
    const {scene,room,locks,root}=setup(),obstacles=[];
    scene.rotation.y=yaw;
    const ticket=room.reserve("Vesper",{obstacles});
    ticket.draw(3.4);
    const world=root.localToWorld(new Vector3(.35,.98,-.441));
    const {x,z}=root.worldToLocal(world);
    obstacles.push({x,z,radius:.012});
    assert.equal(ticket.draw(3.5),false);
    assert.equal(locks.size,0);
    assert.equal(room.reserve("Dorian",{obstacles}),null);
  }
});

test("Interrupting either hand allows the next user to weigh ingredients without stale callbacks",()=>{
  const {room,locks}=setup(),second=setup(locks),measure=measureRoom(new Scene(),locks);
  const wash=produceRoom(new Scene(),locks);
  for(const t of [1.2,1.7,2.1,4.5,6.9,7.3,7.8,8.6]){
    const ticket=room.reserve("Dorian");
    ticket.draw(t);
    for(const other of [second.room,measure,wash])assert.equal(other.reserve("Vesper"),null);
    ticket.release();
    const next=measure.reserve("Vesper");
    assert.ok(next.draw(2.5));
    assert.equal(ticket.draw(t),false);
    ticket.release();
    assert.equal(locks.get("island"),next);
    next.release();
    assert.equal(locks.size,0);
  }
});
