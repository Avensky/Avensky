import test from "node:test";
import assert from "node:assert/strict";
import { Box3,Scene,Vector3 } from "three";
import { dinnerCallTake,dinnerCallPose,dinnerGap,dinnerHeroes } from "../previews/home-greetings/dinner-call-motion.mjs";
import { dinnerCallRoom } from "../previews/home-greetings/dinner-call-room.mjs";
import { setPlacesRoom } from "../previews/home-greetings/set-places-room.mjs";
import { setPlacesTake } from "../previews/home-greetings/set-places-motion.mjs";
import { handTarget,partnerPose,expression } from "../previews/home-greetings/motion.mjs";
import { suite } from "../previews/home-greetings/joint-audit.mjs";

const setup=()=>{const scene=new Scene(),claims=new Map();return {scene,claims,room:dinnerCallRoom(scene,claims)}};
const jobs=suite({dinnerCall:dinnerCallTake()});
test("Both host roles and both replies are scanned at each dining capacity",()=>{
  assert.equal(jobs.length,12);assert.equal(new Set(jobs.map(j=>j.label)).size,12);
  for(const args of [[3,0,"accept"],[2,2,"accept"],[2,0,"maybe"]])assert.throws(()=>dinnerCallTake(...args),RangeError);
});
test("Host gestures only with the table-side hand; guest nods or declines with free outer palm; both return",()=>{
  for(const {take} of jobs)for(let role=0;role<2;role++){
    const actor=role?"Vesper":"Dorian",h=role?1.36:1.46;
    const hand=(time,right)=>handTarget(partnerPose("dinnerCall",time,role,false,take),right,h,.58,.05);
    const host=role===take.host,side=role===0;
    for(let i=0;i<=take.duration*60;i++){
      const t=i/60,p=partnerPose("dinnerCall",t,role,false,take);
      assert.equal(p.gap,dinnerGap);assert.deepEqual(p.feet,[[0,0,0],[0,0,0]]);
      assert.deepEqual(p,dinnerCallPose(t,role,take));
      assert.ok(Object.values(expression(p)).every(v=>v>=0&&v<=1));
      for(const right of [true,false]){
        const k=hand(t,right);
        assert.ok(k.palm.every(Number.isFinite));
        assert.ok(k.palm[0]<dinnerGap-.19,actor+" reaches into guest's space");
        if(host?right!==side:take.reply==="accept"||right===side)assert.deepEqual(k.palm,hand(0,right).palm);
      }
    }
    for(const r of [true,false])assert.deepEqual(hand(take.duration,r),hand(0,r));
    if(host)assert.notDeepEqual(hand(2.5,side).palm,hand(0,side).palm);
    if(!host&&take.reply==="decline")assert.notDeepEqual(hand(3.8,!side).palm,hand(0,!side).palm);
    if(!host&&take.reply==="accept")assert.ok(dinnerCallPose(3.56,role,take).nod>.1);
  }
});
test("Fully set dining fixture never moves or duplicates plates; 2/4/6 seats clear standing zones",()=>{
  for(const places of [2,4,6]){
    const {scene,room}=setup(),take=dinnerCallTake(places),ticket=room.offer(take).accept("Vesper"),root=scene.children[0];
    assert.ok(ticket);scene.updateMatrixWorld(true);
    const props=root.children.filter(o=>o.name.startsWith("setting "));
    assert.equal(props.length,places);assert.ok(props.every(x=>x.visible&&x.children.filter(o=>o.name==="plate").length===1));
    const meal=root.getObjectByName("serving meal");assert.ok(meal.visible&&meal.getObjectByName("serving platter"));
    const mealBounds=new Box3().setFromObject(meal,true);
    for(const prop of props)assert.equal(mealBounds.intersectsBox(new Box3().setFromObject(prop,true)),false);
    const before=props.map(o=>o.getWorldPosition(new Vector3()));
    for(let i=0;i<places;i++){
      const chair=root.getObjectByName("chair "+i);
      assert.ok(new Box3().setFromObject(chair,true).min.z>.6);
    }
    for(const t of [0,3.1,6.9,1.2,0]){assert.ok(ticket.draw(t));assert.deepEqual(before,props.map(o=>o.getWorldPosition(new Vector3())));}
    ticket.release();assert.equal(root.visible,false);
  }
});
test("Only the intended guest responds; acceptance selects a free seat and leaves no claim after cancellation",()=>{
  const {room,claims}=setup(),take=dinnerCallTake(4,1);
  const pending=room.offer(take,{occupiedSeats:new Set([0,1])});assert.equal(pending.accept("Vesper"),null);
  assert.equal(claims.size,0);const ticket=pending.accept("Dorian");assert.equal(ticket.seat,2);
  assert.equal(claims.size,4);assert.equal(claims.get("dinner:seat:2"),ticket);
  ticket.release();assert.equal(claims.size,0);assert.equal(ticket.draw(2),false);
});
test("Decline never reserves the table or a seat; stale invite and stale ticket cannot change another session",()=>{
  const {room,claims}=setup(),take=dinnerCallTake();
  const prior=room.offer(take);prior.cancel();const invite=room.offer(take);
  assert.equal(prior.accept("Vesper"),null);const no=invite.decline("Vesper");
  assert.equal(no.seat,null);assert.equal(claims.has("table"),false);assert.equal(claims.size,2);
  no.release();const next=room.offer(take).accept("Vesper");no.release();assert.ok(next.draw(4));next.release();assert.equal(claims.size,0);
});
test("Missing meal, no free seats, unavailable guest, blocked aisle and occupied table deny the call",()=>{
  const take=dinnerCallTake();
  for(const conditions of [{mealReady:false},{occupiedSeats:new Set([0,1])},{Vesper:{available:false}},{Dorian:{rightBusy:true}},{obstacles:[{x:-dinnerGap,z:.4,radius:.15}]}]){
    const {room,claims}=setup();assert.equal(room.offer(take,conditions),null);assert.equal(claims.size,0);
  }
  const {room,claims,scene}=setup(),settings=setPlacesRoom(scene,claims),setting=settings.reserve(setPlacesTake(),"Dorian");
  assert.ok(setting);assert.equal(room.offer(take),null);setting.release();assert.ok(room.offer(take));
});
test("Two local clients contend atomically; loss of guest, seat, or fixture releases only its own claims",()=>{
  const take=dinnerCallTake(4);
  const {room,claims,scene}=setup(),other=dinnerCallRoom(scene,claims);
  const conditions={Vesper:{available:true},occupiedSeats:new Set()};
  const a=room.offer(take,conditions),b=other.offer(take);assert.ok(a&&b);
  const ticket=a.accept("Vesper");assert.ok(ticket);assert.equal(b.accept("Vesper"),null);
  conditions.Vesper.available=false;assert.equal(ticket.draw(2),false);assert.equal(claims.size,0);
  conditions.Vesper.available=true;const next=room.offer(take,conditions).accept("Vesper");
  conditions.occupiedSeats.add(next.seat);assert.equal(next.draw(4),false);assert.equal(claims.size,0);
  const last=room.offer(take,conditions).accept("Vesper");const root=scene.children.find(o=>o.visible);
  root.getObjectByName("plate").removeFromParent();
  claims.set("table","other");assert.equal(last.draw(4),false);assert.deepEqual([...claims],[["table","other"]]);
});
test("A new missing prop or occupied seat between offer and reply prevents acceptance",()=>{
  const {room,claims,scene}=setup(),take=dinnerCallTake();
  const conditions={occupiedSeats:new Set()};let invite=room.offer(take,conditions);conditions.occupiedSeats.add(0);conditions.occupiedSeats.add(1);
  assert.equal(invite.accept("Vesper"),null);conditions.occupiedSeats.clear();invite=room.offer(take,conditions);
  scene.children[0].getObjectByName("serving meal").visible=false;
  assert.equal(invite.accept("Vesper"),null);assert.equal(claims.size,0);
});
