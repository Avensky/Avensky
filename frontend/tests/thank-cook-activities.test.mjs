import test from "node:test";
import assert from "node:assert/strict";
import {Scene,Mesh,BoxGeometry,MeshBasicMaterial} from "three";
import {thankCookTake,thankCookState,thankCookHeroes} from "../previews/home-greetings/thank-cook-motion.mjs";
import {thankCookRoom} from "../previews/home-greetings/thank-cook-room.mjs";
import {lastPieceTake} from "../previews/home-greetings/last-piece-motion.mjs";
import {lastPieceRoom} from "../previews/home-greetings/last-piece-room.mjs";
import {partnerPose,handTarget,expression} from "../previews/home-greetings/motion.mjs";
import {suite} from "../previews/home-greetings/joint-audit.mjs";
const fixture=()=>{
  const scene=new Scene(),claims=new Map(),table=group=>{
    const m=new Mesh(new BoxGeometry(.7,.032,.7),new MeshBasicMaterial());m.position.y=.774;group.add(m);
  };
  return {scene,claims,table,room:thankCookRoom(scene,table,claims),root:scene.children[0]};
};
test("Thanking the cook is a separate take with both diner and reply choices",()=>{
  const jobs=suite({thankCook:thankCookTake()});
  assert.deepEqual(jobs.map(j=>[j.take.sender,j.take.reply]),[[0,"accept"],[0,"decline"],[1,"accept"],[1,"decline"]]);
  assert.equal(new Set(jobs.map(j=>j.label)).size,4);assert.ok(jobs.every(j=>j.id==="thankCook"));
  assert.throws(()=>thankCookTake(2),RangeError);assert.throws(()=>thankCookTake(0,"skip"),RangeError);
});
for(const sender of [0,1])for(const reply of ["accept","decline"]){
  const take=thankCookTake(sender,reply);
  test(thankCookHeroes[sender]+" thanks / "+reply+": alternating free-hand gestures, planted 60Hz return",()=>{
    const hands=(t,r)=>[true,false].map(right=>handTarget(partnerPose("thankCook",t,r,false,take),right,r?1.36:1.46,.58,.05));
    const start=[0,1].map(r=>hands(0,r));let prior=start;
    for(let i=0;i<=Math.ceil(take.duration*60);i++){
      const t=i/60,q=thankCookState(t,take),next=[0,1].map(r=>hands(t,r));
      assert.equal(q.cook,1-sender);
      for(const r of [0,1]){
        const pose=partnerPose("thankCook",t,r,false,take);
        assert.equal(pose.sit,1);assert.deepEqual(pose.feet,[[-.13,0,0],[-.13,0,0]]);
        assert.equal(pose.cup,null);assert.equal(pose.grip,0);
        assert.ok(Object.values(expression(pose)).every(x=>x>=0&&x<=1));
        for(const k of ["palm","wrist","along","normal"])assert.deepEqual(next[r][1][k],start[r][1][k]);assert.ok(next[r].every(h=>h.wrap===0));
        for(const [j,h] of next[r].entries())assert.ok(Math.hypot(...h.palm.map((v,k)=>v-prior[r][j].palm[k]))<.04);
      }
      prior=next;
    }
    assert.notDeepEqual(hands(.99,sender)[0].palm,start[sender][0].palm);
    assert.notDeepEqual(hands(2.75,1-sender)[0].palm,start[1-sender][0].palm);
    assert.deepEqual(hands(take.duration,0),start[0]);assert.deepEqual(hands(take.duration,1),start[1]);
    assert.equal(thankCookState(take.duration,take).label,"Rest");
    assert.equal(thankCookState(2.75,take).label,reply==="accept"?"You're welcome":"Respect decline");
    const response=expression(partnerPose("thankCook",2.75,1-sender,false,take));
    assert.ok(reply==="accept"?response.smile>.3:response.smile<.18);
  });
}
test("Both reply paths preserve exactly two empty personal plates, even with reverse seek",()=>{
  for(const sender of [0,1])for(const reply of ["accept","decline"]){
    const {room,root,claims}=fixture(),take=thankCookTake(sender,reply),ticket=room.offer(take)[reply](thankCookHeroes[1-sender]);
    const plates=thankCookHeroes.map(h=>root.getObjectByName(h+" empty plate")),fixed=plates.map(p=>p.position.clone());
    for(const time of [0,1,2.8,5.4,1.2,0,3.3]){
      assert.ok(ticket.draw(time));assert.equal(root.children.length,3);
      plates.forEach((p,r)=>{assert.equal(p.userData.owner,thankCookHeroes[r]);assert.ok(p.position.equals(fixed[r]));assert.equal(p.children.length,2);});
    }
    ticket.release();assert.equal(root.visible,false);assert.equal(claims.size,0);assert.equal(ticket.draw(0),false);
  }
});
test("Unavailable people or meal, busy hands, occupied/missing plate or seat, blocked paths refuse an offer",()=>{
  for(const c of [{available:false},{mealFinished:false},{blockedSeats:new Set([0])},{blockedSeats:new Set([1])},
    {Dorian:{available:false}},{Vesper:{occupiedSeat:true}},{Dorian:{rightBusy:true}},{Vesper:{leftBusy:true}},
    {Dorian:{plateOccupied:true}},{Vesper:{missingPlate:true}},{obstacles:[{x:-.33,z:0,radius:.05}]}]){
    const {room,claims}=fixture();assert.equal(room.offer(thankCookTake(),c),null);assert.equal(claims.size,0);
  }
  const {room,root,claims}=fixture(),take=thankCookTake(),first=room.offer(take);
  assert.equal(first.accept("Dorian"),null);first.cancel();assert.equal(first.accept("Vesper"),null);
  const second=room.offer(take);root.getObjectByName("Vesper empty plate").removeFromParent();
  assert.equal(second.decline("Vesper"),null);assert.equal(claims.size,0);
});
test("Concurrent local dining actions contend for the same table; stale reply or release cannot take ownership",()=>{
  const {room,claims,scene,table}=fixture(),lastPiece=lastPieceRoom(scene,table,claims),take=thankCookTake();
  const pending=room.offer(take),winner=lastPiece.offer(lastPieceTake()).accept("Vesper");
  assert.equal(pending.accept("Vesper"),null);winner.release();
  const first=room.offer(take).accept("Vesper");assert.equal(lastPiece.offer(lastPieceTake()),null);
  claims.set("table","replacement");assert.equal(first.draw(1),false);assert.deepEqual([...claims],[["table","replacement"]]);
  claims.delete("table");const next=room.offer(take).decline("Vesper");
  first.release();assert.ok(next.draw(3));assert.equal(lastPiece.offer(lastPieceTake()),null);
  next.release();assert.equal(claims.size,0);
});
test("Disconnect, busy hand, removed or externally displaced fixture interrupts without overwriting state",()=>{
  for(const change of [(r,c)=>c.Vesper.available=false,(r,c)=>c.Dorian.rightBusy=true,r=>r.getObjectByName("Vesper empty plate").removeFromParent(),
    r=>r.getObjectByName("Dorian empty plate").position.x+=.05,r=>r.getObjectByName("Dorian empty plate").userData.owner="server",
    r=>r.add(r.getObjectByName("Dorian empty plate").clone())]){
    const {room,root,claims}=fixture(),conditions={Dorian:{},Vesper:{}},ticket=room.offer(thankCookTake(),conditions).accept("Vesper");
    assert.ok(ticket.draw(1));change(root,conditions);
    const p=root.getObjectByName("Dorian empty plate"),pos=p.position.clone(),owner=p.userData.owner;
    assert.equal(ticket.draw(2),false);assert.ok(p.position.equals(pos));assert.equal(p.userData.owner,owner);
    assert.equal(root.visible,false);assert.equal(claims.size,0);assert.equal(ticket.draw(3),false);
  }
});
