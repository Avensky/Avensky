import test from "node:test";
import assert from "node:assert/strict";
import {Scene,Mesh,BoxGeometry,MeshBasicMaterial} from "three";
import {glassHeroes,glassRadius,glassHome,glassFill,raiseGlassTake,raiseGlassState} from "../previews/home-greetings/raise-glass-motion.mjs";
import {raiseGlassRoom} from "../previews/home-greetings/raise-glass-room.mjs";
import {mealTalkRoom} from "../previews/home-greetings/meal-talk-room.mjs";
import {mealTalkTake} from "../previews/home-greetings/meal-talk-motion.mjs";
import {partnerPose,handTarget,expression} from "../previews/home-greetings/motion.mjs";
import {suite} from "../previews/home-greetings/joint-audit.mjs";
const fixture=()=>{
  const scene=new Scene(),claims=new Map(),table=group=>{
    const m=new Mesh(new BoxGeometry(.7,.032,.7),new MeshBasicMaterial());m.position.y=.774;group.add(m);
  };
  const room=raiseGlassRoom(scene,table,claims);
  return {scene,claims,table,room,root:scene.children[0]};
};
test("Raise a glass is separate from the clinking toast and scans all four participant/response combinations",()=>{
  const jobs=suite({raiseGlass:raiseGlassTake()});
  assert.deepEqual(jobs.map(j=>[j.take.lead,j.take.reply]),[[0,"accept"],[0,"decline"],[1,"accept"],[1,"decline"]]);
  assert.equal(new Set(jobs.map(j=>j.label)).size,4);assert.ok(jobs.every(j=>j.id==="raiseGlass"&&j.partner==="Vesper"));
  assert.throws(()=>raiseGlassTake(3),RangeError);assert.throws(()=>raiseGlassTake(1,"skip"),RangeError);
});
for(const lead of [0,1])for(const reply of ["accept","decline"]){
  const take=raiseGlassTake(lead,reply);
  test(glassHeroes[lead]+" leads / "+reply+": 60Hz personal glass ownership, planted feet and smooth recovery",()=>{
    const lifts=[0,0],returns=[0,0],init=glassHeroes.map((_,r)=>partnerPose("raiseGlass",0,r,false,take));
    let previous,prior;
    for(let i=0;i<=Math.ceil(take.duration*60);i++){
      const t=i/60,q=raiseGlassState(t,take),hands=[];
      // No contact, spill, sip or transfer. Glasses remain vertical.
      assert.ok(Math.hypot(q.people[0].center[0]-q.people[1].center[0],q.people[0].center[2]-q.people[1].center[2])>2*glassRadius);
      for(const p of q.people){
        const r=p.role,pose=partnerPose("raiseGlass",t,r,false,take);
        const h=handTarget(pose,true,r?1.36:1.46,.58,.05),free=handTarget(pose,false,r?1.36:1.46,.58,.05);
        hands.push([h,free]);assert.equal(pose.sit,1);assert.deepEqual(pose.feet,[[-.13,0,0],[-.13,0,0]]);assert.deepEqual(pose.feet,init[r].feet);
        assert.equal(p.fill,glassFill);assert.equal(p.center[3],0);assert.equal(free.wrap,0);
        assert.ok(Object.values(expression(pose)).every(x=>x>=0&&x<=1));
        if(p.owner==="table")assert.deepEqual(p.center,glassHome(r));
        else{assert.equal(p.owner,p.hero);assert.equal(p.grip,1);assert.equal(h.wrap,1);
          // Preserve fitted Vesper coaster clearance and Dorian upright grasp.
          assert.ok(Math.abs(h.palm[1]-p.center[1]-(r?-.0045:.0135))<1e-8);}
        if(previous&&previous.people[r].owner!==p.owner){
          if(p.owner===p.hero)lifts[r]++;else returns[r]++;
        }
        if(!p.raising){assert.equal(p.reach,0);assert.equal(h.wrap,0);assert.deepEqual(h,handTarget(init[r],true,r?1.36:1.46,.58,.05));}
        if(prior)for(const [j,hand] of [h,free].entries())assert.ok(Math.hypot(...hand.palm.map((v,k)=>v-prior[r][j].palm[k]))<.04);
      }
      previous=q;prior=hands;
    }
    const expected=[0,1].map(r=>r===lead||reply==="accept"?1:0);
    assert.deepEqual(lifts,expected);assert.deepEqual(returns,expected);
    assert.equal(raiseGlassState(take.duration,take).label,"Rest");
    for(const r of [0,1])for(const right of [true,false])assert.deepEqual(handTarget(init[r],right,1.46,.58,.05),
      handTarget(partnerPose("raiseGlass",take.duration,r,false,take),right,1.46,.58,.05));
  });
}
test("Seek and reverse seek preserve both personal fixtures and liquid; release restores the same coasters",()=>{
  for(const lead of [0,1])for(const reply of ["accept","decline"]){
    const {room,root,claims}=fixture(),take=raiseGlassTake(lead,reply),ticket=room.offer(take)[reply](glassHeroes[1-lead]);
    for(const t of [0,1.31,2.8,4.2,6.1,8.2,3.4,0,6.35]){
      assert.ok(ticket.draw(t));const q=raiseGlassState(t,take);
      for(const p of q.people){
        const g=root.getObjectByName(p.hero+" personal glass"),c=root.getObjectByName(p.hero+" coaster"),home=glassHome(p.role);
        assert.equal(g.parent,root);assert.deepEqual(g.position.toArray(),p.center.slice(0,3));
        assert.equal(g.userData.owner,p.owner);assert.equal(g.userData.fill,glassFill);
        assert.equal(g.rotation.z,0);assert.equal(g.getObjectByName("water").visible,true);
        assert.deepEqual(c.position.toArray(),[home[0],.7935,home[2]]);
        assert.ok(Math.abs(home[1]-.046-(c.position.y+.0035))<1e-9);
      }
      assert.equal(root.children.filter(o=>o.name.endsWith("personal glass")).length,2);
    }
    ticket.release();assert.equal(claims.size,0);assert.equal(root.visible,false);
    for(const [r,h] of glassHeroes.entries())assert.deepEqual(root.getObjectByName(h+" personal glass").position.toArray(),glassHome(r).slice(0,3));
  }
});
test("Do not reserve unavailable, occluded, occupied or missing seats, glasses and hands",()=>{
  for(const c of [{available:false},{blockedSeats:new Set([0])},{blockedSeats:new Set([1])},
    {Dorian:{emptyGlass:true}},{Vesper:{glassOccupied:true}},{Vesper:{rightBusy:true}},
    {Dorian:{leftBusy:true}},{Vesper:{occupiedSeat:true}},{Dorian:{available:false}},{Vesper:{missingGlass:true}},
    {obstacles:[{x:-.33,z:0,radius:.05}]},{obstacles:[{x:.33,z:0,radius:.05}]}]){
    const {room,claims}=fixture();assert.equal(room.offer(raiseGlassTake(),c),null);assert.equal(claims.size,0);
  }
  const {room,root,claims}=fixture(),take=raiseGlassTake();
  const first=room.offer(take);assert.equal(first.accept("Dorian"),null);assert.equal(room.offer(take),null);
  first.cancel();assert.equal(first.accept("Vesper"),null);
  const second=room.offer(take);root.getObjectByName("Vesper personal glass").removeFromParent();
  assert.equal(second.accept("Vesper"),null);assert.equal(claims.size,0);
});
test("Shared dining claim prevents competing actions and stale invitation or release cannot steal another claim",()=>{
  const {room,claims,scene,table}=fixture(),meal=mealTalkRoom(scene,table,claims),take=raiseGlassTake();
  const invitation=room.offer(take),other=meal.offer(mealTalkTake()).accept("Vesper");
  assert.equal(invitation.accept("Vesper"),null);other.release();
  const ticket=room.offer(take).accept("Vesper");assert.ok(ticket.draw(3));
  assert.equal(meal.offer(mealTalkTake()),null);
  claims.set("table","new owner");assert.equal(ticket.draw(4),false);assert.deepEqual([...claims],[["table","new owner"]]);
  claims.delete("table");const next=room.offer(take).decline("Vesper");assert.ok(next);
  ticket.release();assert.ok(next.draw(4));next.release();assert.equal(claims.size,0);
});
test("Interrupt safely on disconnect, displacement, liquid change, hidden or externally owned glass",()=>{
  for(const change of [
    (root,c)=>c.Vesper.available=false,
    root=>root.getObjectByName("Vesper personal glass").position.x+=.04,
    root=>root.getObjectByName("Dorian personal glass").getObjectByName("water").scale.y=.5,
    root=>root.getObjectByName("Dorian personal glass").userData.fill=0,
    root=>root.getObjectByName("Dorian personal glass").visible=false,
    root=>root.getObjectByName("Dorian personal glass").userData.owner="server",
    root=>root.getObjectByName("Vesper coaster").position.z+=.03
  ]){
    const {room,root,claims}=fixture(),conditions={Vesper:{available:true}},ticket=room.offer(raiseGlassTake(),conditions).accept("Vesper");
    assert.ok(ticket.draw(3));change(root,conditions);
    const g=root.getObjectByName("Dorian personal glass"),owner=g.userData.owner,fill=g.userData.fill;
    assert.equal(ticket.draw(4),false);assert.equal(claims.size,0);assert.equal(root.visible,false);
    if(owner==="server")assert.equal(g.userData.owner,owner);
    if(fill===0)assert.equal(g.userData.fill,0);
    assert.equal(ticket.draw(4),false);
  }
});
