import test from "node:test";
import assert from "node:assert/strict";
import {Scene,Mesh,BoxGeometry,MeshBasicMaterial,Vector3} from "three";
import {lastPieceTake,lastPieceState,lastPieceHeroes,lastPieceStart} from "../previews/home-greetings/last-piece-motion.mjs";
import {portionPlate,servingPlate,portionState} from "../previews/home-greetings/portion-motion.mjs";
import {lastPieceRoom} from "../previews/home-greetings/last-piece-room.mjs";
import {raiseGlassTake} from "../previews/home-greetings/raise-glass-motion.mjs";
import {raiseGlassRoom} from "../previews/home-greetings/raise-glass-room.mjs";
import {partnerPose,handTarget,expression} from "../previews/home-greetings/motion.mjs";
import {suite} from "../previews/home-greetings/joint-audit.mjs";
const fixture=()=>{
  const scene=new Scene(),claims=new Map(),table=group=>{
    const m=new Mesh(new BoxGeometry(.7,.032,.7),new MeshBasicMaterial());m.position.y=.774;group.add(m);
  };
  return {scene,claims,table,room:lastPieceRoom(scene,table,claims),root:scene.children[0]};
};
test("Last-piece offer is distinct from portion and dish pass, covers both senders and replies",()=>{
  const jobs=suite({lastPiece:lastPieceTake()});
  assert.deepEqual(jobs.map(j=>[j.take.sender,j.take.reply]),[[0,"accept"],[0,"decline"],[1,"accept"],[1,"decline"]]);
  assert.equal(new Set(jobs.map(j=>j.label)).size,4);assert.ok(jobs.every(j=>j.id==="lastPiece"&&j.partner==="Vesper"));
  assert.throws(()=>lastPieceTake(5),RangeError);assert.throws(()=>lastPieceTake(0,"skip"),RangeError);
});
for(const sender of [0,1])for(const reply of ["accept","decline"]){
  const take=lastPieceTake(sender,reply);
  test(lastPieceHeroes[sender]+" offers / "+reply+": one roll, recipient-only grasp, smooth planted recovery at 60Hz",()=>{
    const receiver=1-sender,owners=[],init=lastPieceHeroes.map((_,r)=>partnerPose("lastPiece",0,r,false,take));
    const start=lastPieceState(0,take);let prior;
    for(let i=0;i<=Math.ceil(take.duration*60);i++){
      const t=i/60,q=lastPieceState(t,take),hands=[];
      assert.equal(q.count,1);
      if(owners.at(-1)!==q.owner)owners.push(q.owner);
      if(q.owner==="serving dish")assert.deepEqual(q.food.center,start.food.center);
      if(q.owner.endsWith(":plate"))assert.deepEqual(q.food.center,portionState(6.8).center);
      for(const r of [0,1]){
        const pose=partnerPose("lastPiece",t,r,false,take),h=handTarget(pose,true,r?1.36:1.46,.58,.05),free=handTarget(pose,false,r?1.36:1.46,.58,.05);
        hands.push([h,free]);assert.equal(pose.sit,1);assert.deepEqual(pose.feet,[[-.13,0,0],[-.13,0,0]]);
        assert.equal(free.wrap,0);
        assert.ok(Object.values(expression(pose)).every(x=>x>=0&&x<=1));
        if(r===sender||reply==="decline"||t<lastPieceStart){assert.equal(h.wrap,0);assert.equal(pose.portion,undefined);}
        else if(q.owner===lastPieceHeroes[r]+":right"){assert.equal(h.wrap,1);assert.equal(q.food.grip,1);}
        if(prior)for(const [j,hand] of [h,free].entries())assert.ok(Math.hypot(...hand.palm.map((v,k)=>v-prior[r][j].palm[k]))<.04);
      }
      prior=hands;
    }
    assert.deepEqual(owners,reply==="accept"?["serving dish",lastPieceHeroes[receiver]+":right",lastPieceHeroes[receiver]+":plate"]:["serving dish"]);
    assert.equal(lastPieceState(take.duration,take).label,"Rest");
    for(const r of [0,1])for(const right of [true,false]){
      const rest=partnerPose("lastPiece",take.duration,r,false,take);
      const before=handTarget(init[r],right,1.46,.58,.05),after=handTarget(rest,right,1.46,.58,.05);
      assert.deepEqual(after.palm,before.palm);assert.deepEqual(after.along,before.along);assert.deepEqual(after.normal,before.normal);
      assert.equal(after.wrap,0);
    }
  });
}
test("Deterministic forward/reverse seek preserves one roll, unchanged plates and correct recipient-relative world positions",()=>{
  for(const sender of [0,1])for(const reply of ["accept","decline"]){
    const {room,root,claims}=fixture(),take=lastPieceTake(sender,reply),ticket=room.offer(take)[reply](lastPieceHeroes[1-sender]);
    const food=root.getObjectByName("last bread roll"),plates=["serving dish","recipient plate","sender plate"].map(n=>root.getObjectByName(n));
    const fixed=plates.map(p=>p.position.clone());
    for(const t of [0,1.8,3.75,4.24,5.7,6.84,7.44,10,4.6,0,8]){
      assert.ok(ticket.draw(t));const q=lastPieceState(t,take);
      assert.deepEqual(food.position.toArray(),q.food.center);assert.equal(food.userData.owner,q.owner);
      assert.equal(food.userData.count,1);assert.equal(food.parent,root);assert.ok(food.visible);
      assert.equal(root.children.filter(o=>o.name==="last bread roll").length,1);
      food.getWorldPosition(new Vector3()).toArray().forEach((v,i)=>assert.ok(Math.abs(v-q.worldCenter[i])<1e-9));
      plates.forEach((p,i)=>assert.ok(p.position.equals(fixed[i])));
      assert.deepEqual(plates[0].position.toArray(),[servingPlate[0],0,servingPlate[2]]);
      assert.deepEqual(plates[1].position.toArray(),[portionPlate[0],0,portionPlate[2]]);
      for(const p of plates)assert.equal(p.getObjectByName("rim").geometry.parameters.height,.002);
    }
    ticket.release();assert.equal(claims.size,0);assert.equal(root.visible,false);
    assert.equal(food.userData.owner,"serving dish");assert.deepEqual(food.position.toArray(),lastPieceState(0,take).food.center);
  }
});
test("Missing or multiple last pieces, blocked seats, busy hands and occupied recipient plate deny offers",()=>{
  for(const c of [{available:false},{lastPieceCount:0},{lastPieceCount:2},{blockedSeats:new Set([0])},{blockedSeats:new Set([1])},
    {Dorian:{occupiedSeat:true}},{Vesper:{plateOccupied:true}},{Vesper:{rightBusy:true}},{Dorian:{leftBusy:true}},
    {Vesper:{available:false}},{obstacles:[{x:-.33,z:0,radius:.05}]},{obstacles:[{x:.33,z:0,radius:.05}]}]){
    const {room,claims}=fixture();assert.equal(room.offer(lastPieceTake(),c),null);assert.equal(claims.size,0);
  }
  const {room,root,claims}=fixture(),take=lastPieceTake();
  const first=room.offer(take);assert.equal(first.accept("Dorian"),null);assert.equal(room.offer(take),null);
  first.cancel();assert.equal(first.accept("Vesper"),null);
  const second=room.offer(take);root.getObjectByName("last bread roll").removeFromParent();
  assert.equal(second.accept("Vesper"),null);assert.equal(claims.size,0);
});
test("Other dining action wins pending contention; active decline holds claims; stale releases never clear another ticket",()=>{
  const {room,claims,scene,table}=fixture(),glasses=raiseGlassRoom(scene,table,claims),take=lastPieceTake();
  const invitation=room.offer(take),other=glasses.offer(raiseGlassTake()).accept("Vesper");
  assert.equal(invitation.accept("Vesper"),null);other.release();
  const ticket=room.offer(take).accept("Vesper");assert.ok(ticket.draw(5));
  assert.equal(glasses.offer(raiseGlassTake()),null);
  claims.set("table","new owner");assert.equal(ticket.draw(6),false);assert.deepEqual([...claims],[["table","new owner"]]);
  claims.delete("table");const next=room.offer(take).decline("Vesper");assert.ok(next);
  ticket.release();assert.ok(next.draw(4));assert.equal(glasses.offer(raiseGlassTake()),null);
  next.release();assert.equal(claims.size,0);
});
test("Interrupted held roll, changed owner, removed plate and duplicate fixture fail closed without overwriting external state",()=>{
  for(const change of [
    (root,c)=>c.Vesper.available=false,
    (root,c)=>c.lastPieceCount=0,
    root=>root.getObjectByName("last bread roll").position.x+=.05,
    root=>root.getObjectByName("last bread roll").userData.owner="server",
    root=>root.getObjectByName("last bread roll").visible=false,
    root=>root.getObjectByName("recipient plate").removeFromParent(),
    root=>root.add(root.getObjectByName("last bread roll").clone())
  ]){
    const {room,root,claims}=fixture(),conditions={Vesper:{available:true}},ticket=room.offer(lastPieceTake(),conditions).accept("Vesper");
    assert.ok(ticket.draw(5));change(root,conditions);
    const food=root.getObjectByName("last bread roll"),owner=food.userData.owner,pos=food.position.clone();
    assert.equal(ticket.draw(5.5),false);assert.equal(claims.size,0);assert.equal(root.visible,false);
    if(owner==="server")assert.equal(food.userData.owner,owner);
    if(pos.x!==lastPieceState(5).food.center[0])assert.ok(food.position.equals(pos));
    assert.equal(ticket.draw(6),false);
  }
});
