import test from "node:test";
import assert from "node:assert/strict";
import { Box3,Scene,Vector3 } from "three";
import { cookTogetherRoom } from "../previews/home-greetings/cook-together-room.mjs";
import { cookTogetherTake,cookTask,cookTime,cookLanes } from "../previews/home-greetings/cook-together-motion.mjs";
import { partnerPose,handTarget,expression } from "../previews/home-greetings/motion.mjs";
import { suite } from "../previews/home-greetings/joint-audit.mjs";
import { batterState } from "../previews/home-greetings/batter-motion.mjs";
import { seasonState } from "../previews/home-greetings/season-motion.mjs";
import { batterRoom } from "../previews/home-greetings/batter-room.mjs";

const heroes=["Dorian","Vesper"],near=(a,b)=>assert.ok(Math.abs(a-b)<1e-6,`${a} != ${b}`);
function setup(){
  const scene=new Scene(),locks=new Map(),room=cookTogetherRoom(scene,locks),root=scene.children[0];
  const lane=role=>root.getObjectByName("cook lane "+role);
  const station=(take,role)=>lane(role).children[cookTask(take,role)==="batter"?0:1];
  return {scene,locks,room,root,lane,station};
}
test("Both task orders and both consent outcomes enter the full audit",()=>{
  const cases=suite({cookTogether:cookTogetherTake()});
  assert.deepEqual(cases.map(({take})=>[take.swapped,take.reply]),[[false,"accept"],[false,"decline"],[true,"accept"],[true,"decline"]]);
  assert.equal(cases.every(({take})=>!take.solo),true);
});
for(const swapped of [false,true]){
  test("Shared island, independent grip and deterministic return (swap "+swapped+")",()=>{
    const take=cookTogetherTake(swapped),{room,scene,root,station,locks}=setup();
    const ticket=room.offer("Dorian",take).accept("Vesper");
    assert.ok(ticket);
    assert.equal(root.children.filter(o=>o.name==="island").length,1);
    let previous=[];
    for(let i=0;i<=take.duration*60;i++){
      const t=i/60;
      assert.ok(ticket.draw(t));
      scene.updateMatrixWorld(true);
      const bounds=[],palms=[],owners=[];
      for(let role=0;role<2;role++){
        const task=cookTask(take,role),local=cookTime(t,take,role),p=partnerPose("cookTogether",t,role,false,take);
        const node=station(take,role),mix=task==="batter",q=mix?batterState(local):seasonState(local);
        assert.equal(p.offset,cookLanes[role]);assert.ok(p.together);
        assert.deepEqual(p.feet,[[0,0,0],[0,0,0]]);
        assert.ok(Object.values(expression(p)).every(v=>v>=0&&v<=1));
        const utensil=node.getObjectByName(mix?"whisk":"mill"),target=mix?q.right:q.left;
        const at=utensil.getWorldPosition(new Vector3());
        near(at.x,target.x);near(at.y,target.y);near(at.z,target.z+cookLanes[role]);
        assert.equal(node.visible,true);
        assert.equal(node.parent.children.find(o=>o!==node).visible,false);
        if(i%6===0){
          bounds.push(new Box3().setFromObject(node.getObjectByName("board")));
          // Both props must remain inside their distinct board lanes.
          const b=new Box3().setFromObject(utensil);
          assert.ok(b.min.z>=bounds[role].min.z&&b.max.z<=bounds[role].max.z);
        }
        const hands=[false,true].map(right=>{
          const key=handTarget(p,right,role?1.36:1.46,.58,.05);
          return new Vector3(...key.palm).add(new Vector3(0,0,p.offset));
        });
        palms.push(hands);
        owners.push(mix?q.right.owner:q.owner);
        if(i===0)previous.push(hands);
        if(i===take.duration*60){
          for(let k=0;k<2;k++)assert.ok(hands[k].distanceTo(previous[role][k])<1e-6);
          assert.equal(mix?q.mixed:q.t,mix?1:10);
          assert.equal(owners[role],mix?"bowl":"board");
        }
      }
      for(const a of palms[0])for(const b of palms[1])assert.ok(a.distanceTo(b)>.40);
      if(bounds.length)assert.ok(!bounds[0].intersectsBox(bounds[1]));
    }
    const whisk=station(take,swapped?1:0).getObjectByName("whisk");
    ticket.draw(5);const mid=whisk.position.clone();
    ticket.draw(0);ticket.draw(5);assert.ok(whisk.position.equals(mid));
    ticket.release();assert.equal(locks.size,0);assert.equal(root.visible,false);
  });
  test("Decline leaves both hands at rest, all props parked and zero claims (swap "+swapped+")",()=>{
    const take=cookTogetherTake(swapped,"decline"),{room,locks,root}=setup();
    const invite=room.offer("Dorian",take);
    assert.equal(invite.accept("Dorian"),null);
    const ticket=invite.decline("Vesper");
    assert.ok(ticket);
    for(let i=0;i<=192;i++){
      const t=i/60;assert.ok(ticket.draw(t));assert.equal(locks.size,0);
      for(let role=0;role<2;role++){
        const p=partnerPose("cookTogether",t,role,false,take);
        assert.equal(cookTime(t,take,role),0);
        assert.equal(p.active,0);
        assert.equal((p.batter??p.season).right.grip,0);
        assert.equal((p.batter??p.season).left.grip,0);
      }
    }
    assert.equal(invite.accept("Vesper"),null);
    ticket.release();assert.equal(root.visible,false);
  });
}
test("Accept requires the other hero; busy/disconnected hands, blocked approaches and missing or occupied items are atomic",()=>{
  const take=cookTogetherTake();
  for(const hero of heroes)for(const key of ["leftBusy","rightBusy","available"]){
    const {room,locks}=setup(),conditions={[hero]:{[key]:key!=="available"}};
    assert.equal(room.offer("Dorian",take,conditions).accept("Vesper"),null);
    assert.equal(locks.size,0);
  }
  for(const z of cookLanes){
    const {room,locks}=setup();
    assert.equal(room.offer("Dorian",take,{obstacles:[{x:.2,z,radius:.1}]}).accept("Vesper"),null);
    assert.equal(locks.size,0);
  }
  for(const key of ["island","board","bowl","whisk","batter","dish","mill","peppercorns","cook lane 0","cook lane 1"]){
    const {room,locks,root}=setup();locks.set(key,"other");
    assert.equal(room.offer("Dorian",take).accept("Vesper"),null);
    assert.deepEqual([...locks],[[key,"other"]]);assert.equal(root.visible,false);
  }
  for(const [role,key] of [[0,"whisk"],[1,"mill"],[1,"dish"],[0,"board"]]){
    const {room,locks,station,root}=setup();station(take,role).getObjectByName(key).removeFromParent();
    assert.equal(room.offer("Dorian",take).accept("Vesper"),null);
    assert.equal(locks.size,0);assert.equal(root.visible,false);
  }
});
test("Separate local clients cannot double accept; disconnect, changed prop and stale releases permit safe rejoin",()=>{
  const take=cookTogetherTake(),{room,scene,locks,station}=setup();
  const alone=batterRoom(scene,locks),conditions={Vesper:{available:true}};
  const cancelled=room.offer("Vesper",take);cancelled.cancel();
  const first=room.offer("Dorian",take,conditions);
  assert.equal(cancelled.accept("Dorian"),null);
  assert.equal(room.offer("Vesper",take),null);
  assert.equal(first.accept("Dorian"),null);
  const ticket=first.accept("Vesper");
  assert.ok(ticket);assert.equal(first.accept("Vesper"),null);assert.equal(alone.reserve("Dorian"),null);
  assert.ok(ticket.draw(5));
  conditions.Vesper.available=false;
  assert.equal(ticket.draw(5.1),false);assert.equal(locks.size,0);
  conditions.Vesper.available=true;
  const resumed=room.offer("Vesper",take,conditions).accept("Dorian");
  ticket.release();assert.ok(resumed.draw(3));
  station(take,1).getObjectByName("mill").position.x+=.01;
  assert.equal(resumed.draw(3.1),false);assert.equal(locks.size,0);
  const solo=alone.reserve("Vesper");assert.ok(solo);resumed.release();assert.ok(solo.draw(3));solo.release();
});
