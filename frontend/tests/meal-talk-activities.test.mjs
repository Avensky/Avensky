import test from "node:test";
import assert from "node:assert/strict";
import {Scene,Mesh,BoxGeometry,MeshBasicMaterial} from "three";
import {mealTalkTake,mealTalkState,mealHeroes,mealFoods} from "../previews/home-greetings/meal-talk-motion.mjs";
import {mealTalkRoom} from "../previews/home-greetings/meal-talk-room.mjs";
import {biteTake} from "../previews/home-greetings/bite-motion.mjs";
import {biteRoom} from "../previews/home-greetings/bite-room.mjs";
import {napkinRoom} from "../previews/home-greetings/napkin-room.mjs";
import {napkinTake} from "../previews/home-greetings/napkin-motion.mjs";
import {partnerPose,handTarget,expression} from "../previews/home-greetings/motion.mjs";
import {suite} from "../previews/home-greetings/joint-audit.mjs";
function fixture(){
  const scene=new Scene(),claims=new Map(),cafeTable=group=>{
    const m=new Mesh(new BoxGeometry(.7,.03,.7),new MeshBasicMaterial());m.position.y=.775;group.add(m);
  };
  return {scene,claims,cafeTable,room:mealTalkRoom(scene,cafeTable,claims)};
}
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-8,a+" vs "+b);
test("Meal conversation exposes both leaders and both responses to the fitted strict scanner",()=>{
  const jobs=suite({mealTalk:mealTalkTake()});
  assert.deepEqual(jobs.map(({take})=>[take.lead,take.reply]),[[0,"accept"],[0,"decline"],[1,"accept"],[1,"decline"]]);
  assert.equal(new Set(jobs.map(j=>j.label)).size,4);
  assert.ok(jobs.every(j=>j.partner==="Vesper"&&!j.take.solo));
  assert.throws(()=>mealTalkTake(2),RangeError);assert.throws(()=>mealTalkTake(0,"skip"),RangeError);
});
for(const lead of [0,1])for(const reply of ["accept","decline"]){
  const take=mealTalkTake(lead,reply);
  test(`${mealHeroes[lead]} leads / ${reply}: ordered bites, one speaker, no speech during own bite, returns to lap`,()=>{
    const consumed=[0,0],spoke=[false,false],starts=mealTalkState(0,take),ends=mealTalkState(take.duration,take);
    const initial=mealHeroes.map((_,role)=>partnerPose("mealTalk",0,role,false,take));
    let previous,priorHands;
    for(let i=0;i<=Math.ceil(take.duration*60);i++){
      const t=i/60,state=mealTalkState(t,take),allHands=[];
      assert.ok(state.people.filter(p=>p.speaking>0).length<=1);
      assert.ok(state.people.filter(p=>p.food.owner==="right").length<=1);
      for(const p of state.people){
        const role=p.role,pose=partnerPose("mealTalk",t,role,false,take),h=handTarget(pose,true,role?1.36:1.46,.58,.05),
          free=handTarget(pose,false,role?1.36:1.46,.58,.05);
        allHands.push([h,free]);assert.equal(pose.sit,1);assert.deepEqual(pose.feet,initial[role].feet);assert.equal(free.wrap,0);
        assert.ok(Object.values(expression(pose)).every(v=>v>=0&&v<=1));
        if(p.speaking){spoke[role]=true;assert.equal(p.eating,false);assert.equal(p.food.owner,"personal plate");}
        if(p.food.owner==="right"){assert.equal(p.eating,true);assert.equal(p.food.grip,1);assert.equal(h.wrap,1);}
        if(p.food.bitten&&!previous?.people[role].food.bitten){
          consumed[role]++;assert.equal(p.food.mouth,1);if(role!==lead)assert.equal(consumed[lead],1);
        }
        if(previous?.people[role].food.bitten)assert.equal(p.food.bitten,true);
        if(priorHands)for(const [j,hand] of [h,free].entries()){
          assert.ok(Math.hypot(...hand.palm.map((v,k)=>v-priorHands[role][j].palm[k]))<.04);
        }
      }
      priorHands=allHands;previous=state;
    }
    assert.equal(ends.label,"Rest");assert.deepEqual(consumed,reply==="accept"?[1,1]:[0,0]);assert.deepEqual(spoke,[true,true]);
    for(const role of [0,1]){
      assert.deepEqual(starts.people[role].food.center,ends.people[role].food.center);
      for(const right of [true,false])assert.deepEqual(handTarget(initial[role],right,1.46,.58,.05),
        handTarget(partnerPose("mealTalk",take.duration,role,false,take),right,1.46,.58,.05));
    }
  });
}
test("Replay retains two plates and unique food owners in either direction, including reverse seek",()=>{
  for(const lead of [0,1])for(const reply of ["accept","decline"]){
    const {room,scene,claims}=fixture(),take=mealTalkTake(lead,reply),invite=room.offer(take);
    const ticket=invite[reply](mealHeroes[1-lead]),root=scene.children[0];
    for(const t of [0,4,6,8.3,13,15,19,5.7,1.6,0,19]){
      assert.ok(ticket.draw(t));const q=mealTalkState(t,take);
      for(const p of q.people){
        const food=root.getObjectByName(p.hero+" food"),plate=root.getObjectByName(p.hero+" personal plate");
        // Keep the shallow rim corrected after the fitted set-down scan
        // without lifting or floating the food anchor.
        const rim=plate.getObjectByName("rim"),base=plate.getObjectByName("base");
        near(rim.geometry.parameters.height,.003);near(rim.position.y-rim.geometry.parameters.height/2,.802);
        near(base.position.y+base.geometry.parameters.height/2,.802);
        assert.equal(food.parent,plate.parent);assert.deepEqual(food.position.toArray(),p.food.center);
        assert.equal(food.userData.owner,p.hero+":"+p.food.owner);assert.equal(food.userData.bitten,p.food.bitten);
        assert.deepEqual(food.children.filter(m=>m.visible).map(m=>m.name),[mealFoods[p.role]+(p.food.bitten?" bitten":" whole")]);
        const world=food.getWorldPosition(food.position.clone()),side=p.role?1:-1;
        near(world.x,p.food.center[0]*side);near(world.y,p.food.center[1]);near(world.z,p.food.center[2]*side);
      }
    }
    ticket.release();assert.equal(root.visible,false);assert.equal(claims.size,0);assert.equal(ticket.draw(0),false);
  }
});
test("Invitation validates either seat, food and hand availability; wrong player, stale response and cancel cannot claim",()=>{
  const take=mealTalkTake();
  for(const conditions of [{available:false},{blockedSeats:new Set([0])},{blockedSeats:new Set([1])},
    {Dorian:{emptyPlate:true}},{Vesper:{plateOccupied:true}},{Vesper:{rightBusy:true}},
    {Dorian:{leftBusy:true}},{Vesper:{occupiedSeat:true}},{Dorian:{available:false}},
    {obstacles:[{x:-.33,z:0,radius:.05}]},{obstacles:[{x:.33,z:0,radius:.05}]}]){
    const {room,claims}=fixture();assert.equal(room.offer(take,conditions),null);assert.equal(claims.size,0);
  }
  const {room,scene,claims}=fixture();
  const first=room.offer(take);assert.equal(first.accept("Dorian"),null);assert.equal(room.offer(take),null);
  first.cancel();assert.equal(first.accept("Vesper"),null);assert.equal(claims.size,0);
  const second=room.offer(take);scene.children[0].getObjectByName("Vesper personal plate").removeFromParent();
  assert.equal(second.accept("Vesper"),null);assert.equal(claims.size,0);
});
test("Shared table blocks competing bites and napkins, late competing claims preserve owners",()=>{
  const {scene,claims,room,cafeTable}=fixture(),bite=biteRoom(scene,cafeTable,claims),napkin=napkinRoom(scene,cafeTable,claims);
  const take=mealTalkTake(),invite=room.offer(take),held=bite.reserve(biteTake(),"Vesper");
  assert.equal(invite.accept("Vesper"),null);held.release();
  const ticket=room.offer(take).accept("Vesper");assert.ok(ticket.draw(5));
  assert.equal(bite.reserve(biteTake(),"Dorian"),null);assert.equal(napkin.reserve(napkinTake(),"Vesper"),null);
  claims.set("table","new owner");assert.equal(ticket.draw(6),false);assert.deepEqual([...claims],[["table","new owner"]]);
  claims.delete("table");const next=room.offer(take).decline("Vesper");assert.ok(next);ticket.release();
  assert.ok(next.draw(2));assert.equal(bite.reserve(biteTake(),"Dorian"),null);next.release();assert.equal(claims.size,0);
});
test("Interrupt on actor disconnect, moved or hidden food, moved plate or owner without clobbering displacement",()=>{
  for(const change of [
    (root,conditions)=>conditions.Vesper.available=false,
    root=>{root.getObjectByName("Dorian food").position.x+=.04;},
    root=>{root.getObjectByName("roll whole").visible=false;},
    root=>{root.getObjectByName("Vesper personal plate").position.z+=.03;},
    root=>{root.getObjectByName("Dorian food").userData.owner="world authority";},
    root=>{root.getObjectByName("fruit whole").scale.setScalar(3);}
  ]){
    const {room,scene,claims}=fixture(),conditions={Vesper:{available:true}},root=scene.children[0];
    const ticket=room.offer(mealTalkTake(),conditions).accept("Vesper");
    assert.ok(ticket.draw(4));change(root,conditions);
    const food=root.getObjectByName("Dorian food"),before=food.position.clone(),owner=food.userData.owner;
    assert.equal(ticket.draw(5),false);assert.equal(claims.size,0);assert.equal(root.visible,false);
    if(owner==="world authority"||before.x!==mealTalkState(4).people[0].food.center[0]){
      assert.ok(food.position.equals(before));assert.equal(food.userData.owner,owner);
    }
    assert.equal(ticket.draw(5),false);
  }
});
