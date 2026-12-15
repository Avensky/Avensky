import { coffeeStation } from "../previews/home-greetings/coffee-station.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import {
  stationZ, servingSlots, coffee, coffeeService, chooseService, expression, handTarget, partnerPose, serviceChoices, serviceTake,
} from "../previews/home-greetings/motion.mjs";

const choose=(take,action,state)=>chooseService(take,take.duration,action,state);
const pose=(take,t,role)=>partnerPose("service",t,role,false,take);
const hands=(take,t,role)=>[true,false].map(right=>
  handTarget(pose(take,t,role),right,role?1.36:1.46,.58,.05));

for(const count of [1,2,3,4]){
  const brew=serviceTake(count),table=choose(brew,"table"),offer=choose(table,"offer");
  const tray=coffeeService(table,table.duration).cups;
  test(count+" cup order can be offered from the counter or table without an early transfer",()=>{
    assert.deepEqual(choose(brew,"offer"),offer);
    assert.throws(()=>choose(brew,"accept"));
    assert.throws(()=>chooseService(offer,offer.duration-.01,"accept"));
    assert.deepEqual(serviceChoices(offer,offer.duration),["accept","decline"]);
    assert.deepEqual(coffeeService(offer,offer.duration).cups,tray);
    assert.ok(tray.every(c=>c.fill===1 && c.pos[0]<0));
    for(const state of [{available:false},{occupied:true}]){
      assert.throws(()=>choose(table,"offer",state));
      assert.throws(()=>choose(offer,"accept",state));
      assert.deepEqual(serviceChoices(offer,offer.duration,state),["decline"]);
      assert.equal(choose(offer,"decline",state).count,count);
    }
  });
  for(const reply of ["accept","decline"]){
    test(count+" cup order / "+reply+" preserves the batch, grip timing and seated return",()=>{
      const take=choose(offer,reply);
      for(const t of [brew.duration,table.duration,offer.duration,take.duration]){
        assert.deepEqual(serviceChoices(take,t),[]);
        assert.throws(()=>chooseService(take,t,"accept"));
      }
      for(const role of [0,1]){
        assert.deepEqual(hands(take,offer.duration,role),hands(offer,offer.duration,role));
        assert.deepEqual(hands(take,take.duration,role).map(h=>h.palm),
          hands(table,table.duration,role).map(h=>h.palm));
      }
      for(let i=Math.round(table.duration*60);i<=Math.round(take.duration*60);i++){
        const t=i/60,s=coffeeService(take,t);
        assert.equal(s.cups.length,count);
        assert.deepEqual(s.cups.slice(1),tray.slice(1));
        if(!s.live){
          assert.deepEqual(s.cups,tray);
          for(const role of [0,1])assert.equal(pose(take,t,role).grip,0);
        }else{
          assert.equal(reply,"accept");
          const transfer=coffee("pass",s.after,true);
          assert.deepEqual(s.cups[0].pos,transfer.cups[0].pos);
          for(const role of [0,1])assert.equal(pose(take,t,role).grip,transfer.grip[role]);
        }
      }
      const end=coffeeService(take,take.duration).cups;
      assert.equal(end.filter(c=>c.pos[0]>0).length,reply==="accept"?1:0);
      assert.deepEqual(coffeeService(take,offer.duration).cups,tray);
      assert.deepEqual(coffeeService(take,take.duration).cups,end);
    });
  }
}

test("A nod precedes the lift. A refusal opens the guest palm while the host lets go of the gesture",()=>{
  const yes=serviceTake(2,"accept"),no=serviceTake(2,"decline");
  assert.ok(pose(yes,14.88,1).nod>.15);
  assert.ok(expression(pose(yes,15,1)).smile>.45);
  assert.ok(pose(no,14.9,1).turn*pose(no,15.4,1).turn<0);
  assert.ok(hands(no,15,1)[0].normal[0]>.8);
  assert.ok(hands(no,14.2,0)[0].normal[1]>.85);
  assert.equal(pose(no,16.4,0).gesture,0);
  assert.equal(pose(no,16.4,1).gesture,0);
  for(const role of [0,1])assert.equal(pose(yes,20.12,role).grip,1);
});

test("Two local readers see the same decision. Stale and interrupted responses cannot move another cup",()=>{
  const offer=choose(serviceTake(4),"offer");
  const current=choose(offer,"decline"), guest=structuredClone(current);
  assert.deepEqual(coffeeService(guest,guest.duration),coffeeService(current,current.duration));
  const restart=serviceTake(1);
  for(const take of [current,guest,restart]){
    for(const reply of ["accept","decline"]){
      assert.throws(()=>chooseService(take,offer.duration,reply),RangeError);
      assert.throws(()=>choose(take,reply),RangeError);
    }
  }
  assert.deepEqual(coffeeService(current,current.duration).cups,coffeeService(offer,offer.duration).cups);
  assert.equal(coffeeService(restart,0).cups.length,1);
});

test("Both right palms wrap opposite sides of the cup at different heights throughout shared contact",()=>{
  const take=serviceTake(4,"accept");
  let shared=0;
  for(let frame=0;frame<=take.duration*60;frame++){
    const t=frame/60;
    if(![0,1].every(role=>pose(take,t,role).grip===1))continue;
    shared++;
    for(const role of [0,1]){
      const p=pose(take,t,role),[right,left]=hands(take,t,role);
      const [x,y,z]=p.cup,sign=role?-1:1;
      const dx=right.palm[0]-p.gap-sign*x,dz=right.palm[2]-sign*z;
      assert.ok(Math.abs(Math.hypot(dx,dz)-.065)<.003);
      assert.ok(dz>.06 && right.normal[2]<-.9);
      assert.ok(sign*(right.palm[1]-y)>.01);
      assert.equal(right.wrap,1);
      assert.equal(left.wrap,0);
    }
  }
  assert.ok(shared>=18);
});

test("The tap and sustained press put the extended index at the dispenser face",()=>{
  const pieces=[];
  coffeeStation((group,size,center)=>{if(group==="rack")pieces.push({size,center})});
  const button=pieces.find(({size})=>size[1]===.038);
  // Original 06 extended index offset measured from the palm in this orientation.
  // Guard the motion target here. Mesh clearance still needs the fitted scan.
  for(const drink of ["coffee","water"]){
    const take=serviceTake(1,"brew",drink);
    for(const t of drink==="coffee"?[.9,1]:[.9,1.4,2.4]){
      const p=pose(take,t,0),[right,left]=hands(take,t,0);
      const {slide,spout}=coffeeService(take,t);
      const [x,y,z]=button.center;
      assert.equal(right.extend,1);
      assert.equal(left.extend,0);
      assert.ok(right.along[0]>.99);
      const [a,b,c]=right.palm;
      const gap=x+slide-button.size[0]/2-(a-p.gap+.10858);
      assert.ok(gap>=0&&gap<.001);
      assert.ok(Math.abs(b+.03345-y-spout)<.005);
      assert.ok(Math.abs(c+p.offset-.01885-z-stationZ)<.005);
    }
  }
});

for(const count of [1,2,3,4]){
  const fill=serviceTake(count,"brew","water");
  test(count+" water servings fill only under stationary nozzles with the right hand pressing",()=>{
    let last=0, flowing=0;
    for(let frame=0;frame<=216;frame++){
      const t=frame/60,state=coffeeService(fill,t),p=pose(fill,t,0);
      assert.equal(state.drink,"water");
      assert.equal(state.cups.length,count);
      assert.deepEqual(p.feet,pose(fill,0,0).feet);
      assert.equal(p.grip,0);
      for(const [i,cup] of state.cups.entries()){
        const [x,z]=servingSlots[i];
        assert.equal(cup.pos[0],x);
        assert.equal(cup.pos[2],stationZ+z);
        assert.ok(cup.fill>=last && cup.fill<=1);
        assert.equal(cup.fill,state.cups[0].fill);
        if(cup.pouring){
          assert.equal(p.touch,1);
          assert.equal(state.slide,0);
          assert.ok(state.spout>cup.pos[1]+.046);
          flowing++;
        }
      }
      last=state.cups[0].fill;
    }
    assert.ok(flowing>=count*80);
    assert.equal(last,1);
    assert.equal(pose(fill,3.25,0).touch,0);
    assert.equal(pose(serviceTake(count),2,0).touch,0);
  });

  test(count+" water servings retain their drink across offers, replies and replay",()=>{
    const table=choose(fill,"table"),offer=choose(table,"offer");
    assert.deepEqual(choose(fill,"offer"),offer);
    for(const state of [{occupied:true},{available:false}]){
      assert.throws(()=>choose(fill,"offer",state));
      assert.throws(()=>choose(offer,"accept",state));
      assert.equal(choose(offer,"decline",state).drink,"water");
    }
    const replies=[choose(offer,"accept"),choose(offer,"decline")];
    if(count>1)replies.push(choose(table,"toast"));
    else assert.throws(()=>choose(table,"toast"));
    for(const take of replies){
      const end=coffeeService(take,take.duration);
      assert.equal(end.drink,"water");
      assert.equal(end.cups.length,count);
      assert.ok(end.cups.every(c=>c.fill===1&&!c.pouring));
      assert.equal(end.cups.filter(c=>c.pos[0]>0).length,take.action==="decline"?0:1);
      assert.deepEqual(coffeeService(structuredClone(take),take.duration),end);
      // Transfer starts later after an answer, but the recorded pour is identical.
      assert.deepEqual(coffeeService(take,2),{...coffeeService(fill,2),after:2-take.start});
      assert.throws(()=>choose(take,"accept"));
    }
  });
}

test("Changing the order during a pour clears all streams and rejects a pending reply",()=>{
  const water=serviceTake(4,"brew","water"),old=choose(water,"offer");
  assert.ok(coffeeService(water,1.5).cups.every(c=>c.pouring));
  const restart=serviceTake(1);
  const state=coffeeService(restart,0);
  assert.equal(state.drink,"coffee");
  assert.equal(state.cups.length,1);
  assert.equal(state.cups[0].fill,0);
  assert.equal(state.cups[0].pouring,false);
  assert.throws(()=>chooseService(restart,old.duration,"accept"));
  assert.throws(()=>serviceTake(1,"brew","unknown"));
});
