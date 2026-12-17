import test from "node:test";
import assert from "node:assert/strict";
import { Scene } from "three";
import { cupSeat, pourState, pourTakes, reservePour, spoutTip, tableTakes, stirState, stirSeat } from "../previews/home-greetings/pour-motion.mjs";
import { pourRoom } from "../previews/home-greetings/pour-room.mjs";
import { partnerPose, handTarget, expression } from "../previews/home-greetings/motion.mjs";
import { suite } from "../previews/home-greetings/joint-audit.mjs";

const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-8, a+" differs from "+b);

test("Full scan includes each pour on both fitted actors",()=>{
  const jobs=suite(Object.fromEntries(Object.entries(tableTakes).filter(([id])=>id!=="portion"&&id!=="bite"&&id!=="napkin"&&id!=="packLeftovers")));
  assert.deepEqual(jobs.map(j=>[j.id,j.partner]),[
    ["tea","Vesper"],["tea","Dorian"],["milk","Vesper"],["milk","Dorian"],["stir","Vesper"],["stir","Dorian"],
    ["refill","Vesper"],["refill","Vesper"],["refill","Vesper"],["wipe","Vesper"],["wipe","Dorian"],
  ]);
  assert.equal(new Set(jobs.map(j=>j.label)).size,11);
});

for(const [id,take] of Object.entries(pourTakes)){
  const start=id==="tea"?0:.68;
  test(id+" only flows from the tilted spout into the open cup",()=>{
    let previous=start,frames=0;
    for(let i=0;i<=Math.ceil(60*take.duration);i++){
      const q=pourState(id,i/60);
      assert.ok(q.fill>=previous && q.fill<1);
      if(q.stream){
        frames++;
        assert.equal(q.grip,1);
        assert.equal(q.owner,"right");
        const [x,y,z]=q.jug,[u,v,w]=q.outlet,[a,b]=spoutTip;
        near(u,x+a*Math.cos(q.angle)-b*Math.sin(q.angle));
        near(v,y+a*Math.sin(q.angle)+b*Math.cos(q.angle));
        near(w,z);
        near(u,cupSeat[0]);
        near(w,cupSeat[2]);
        assert.ok(q.surface<v && v>cupSeat[1]+.092);
        assert.ok(q.fill>previous);
      }else if(q.fill!==previous)assert.equal(q.progress,1);
      previous=q.fill;
    }
    assert.ok(frames>(id==="tea"?90:35));
    near(previous,id==="tea" ? .68 : .84);
    assert.deepEqual(pourState(id,-1).jug,pourState(id,20).jug);
    assert.equal(pourState(id,0).fill,start);
  });

  test(id+" rejects a missing item, wrong fill and overlapping use. Stale release cannot cancel the next owner",()=>{
    const busy=new Map(),state={fill:start};
    for(const key of ["jug","cup","seat"])assert.equal(reservePour(id,"Dorian",busy,{...state,[key]:false}),null);
    assert.equal(reservePour(id,"Dorian",busy,{fill:1}),null);
    const first=reservePour(id,"Dorian",busy,state);
    assert.equal(reservePour(id,"Vesper",busy,state),null);
    first.release();
    const next=reservePour(id,"Vesper",busy,state);
    first.release();
    assert.equal(busy.get("tea").owner,"Vesper");
    next.release();
    assert.equal(busy.size,0);
  });

  for(const role of [0,1])test(id+" keeps the right grip fixed to the jug, feet planted and returns both hands for role "+role,()=>{
    const pose=t=>partnerPose(id,t,role);
    const hand=(p,right)=>handTarget(p,right,role?1.36:1.46,.58,.05);
    const initial=pose(0),end=pose(take.duration);
    for(const side of [true,false])assert.deepEqual(hand(initial,side),hand(end,side));
    const sign=role?-1:1;
    let held;
    for(let i=0;i<=Math.ceil(60*take.duration);i++){
      const t=i/60,q=pourState(id,t),p=pose(t),right=hand(p,true);
      assert.deepEqual(p.feet,initial.feet);
      assert.equal(hand(p,false).wrap,0);
      assert.ok(Object.values(expression(p)).every(x=>x>=0 && x<=1));
      if(q.lift>0)assert.equal(p.grip,1);
      if(p.grip!==1)continue;
      assert.equal(right.wrap,1);
      const [x,y,z]=right.palm;
      const local=[[x-p.gap-p.cup[0]*sign,y-p.cup[1],z-p.cup[2]*sign],right.along,right.normal]
        .flatMap(([a,b,c])=>[a*Math.cos(q.angle)-b*Math.sin(q.angle),a*Math.sin(q.angle)+b*Math.cos(q.angle),c]);
      held??=local;
      local.forEach((v,j)=>near(v,held[j]));
    }
    assert.ok(held);
  });
}

test("Interrupt at full flow clears the actual scene, preserves the next selection and supports rewind",()=>{
  const root=new Scene(),room=pourRoom(root,()=>{});
  const setting=root.children[0], [table,jug,cup,flow]=setting.children;
  const first=room.reserve("tea","Dorian");
  room.draw("tea",3.32);
  assert.ok(flow.visible);
  assert.equal(room.reserve("milk","Vesper"),null);
  first.release();
  assert.ok(!flow.visible && !setting.visible);
  const next=room.reserve("milk","Vesper");
  first.release();
  room.draw("milk",3.23);
  assert.ok(setting.visible && flow.visible);
  near(setting.rotation.y,0);
  room.draw("milk",0);
  assert.ok(!flow.visible);
  near(cup.children.at(-1).scale.y,.68);
  near(jug.rotation.z,0);
  next.release();
  for(const item of [table,jug,cup]){
    setting.remove(item);
    assert.equal(room.reserve("tea","Vesper"),null);
    setting.add(item);
  }
});

test("Three stir circles keep the bowl submerged, shaft inside the rim and handle above it",()=>{
  let remaining=1, lastAngle=0;
  for(let n=0;n<=408;n++){
    const q=stirState(n/60), [x,y,z]=q.bowl, [cx,base,cz]=stirSeat;
    near(Math.hypot(x-cx,z-cz),.017);
    assert.ok(y-.0135>=base+.005 && y+.0135<base+.005+.08*.84);
    assert.ok(q.phase>=lastAngle && q.sugar<=remaining);
    if(q.phase>lastAngle || q.sugar<remaining){
      assert.equal(q.owner,"right");
      assert.equal(q.grip,1);
      assert.equal(q.lift,1);
    }
    const [u,v,w]=q.axis;
    const rim=base+.092, length=(rim-y)/v;
    const gap=.042-Math.hypot(x+length*u-cx,z+length*w-cz)-.003/v;
    assert.ok(gap>0);
    if(q.owner==="cup")assert.ok(gap<.002);
    assert.ok(q.handle[1]-.055*v-.0068>rim);
    remaining=q.sugar;
    lastAngle=q.phase;
  }
  near(lastAngle,6*Math.PI);
  assert.equal(remaining,0);
  assert.deepEqual(stirState(0).handle,stirState(6.8).handle);
});

for(const role of [0,1])test("Stir grip stays on the shaft through release for role "+role,()=>{
  const pose=t=>partnerPose("stir",t,role);
  const hand=(p,right)=>handTarget(p,right,role?1.36:1.46,.58,.05);
  for(const right of [true,false])assert.deepEqual(hand(pose(0),right),hand(pose(6.8),right));
  for(let n=0;n<=408;n++){
    const p=pose(n/60),q=p.stir,h=hand(p,true);
    assert.deepEqual(p.feet,pose(0).feet);
    assert.equal(h.hook,p.grip);
    assert.equal(hand(p,false).hook,0);
    assert.ok(Object.values(expression(p)).every(x=>x>=0 && x<=1));
    if(q.grip!==1)continue;
    const shaft=[p.gap-q.handle[0],q.handle[1],-q.handle[2]];
    // Grip centres calibrated on the two fitted right hands.
    const along=role ? .0565 : .0515, normal=role ? .06075 : .0575;
    shaft.forEach((v,i)=>near(v,h.palm[i]+along*h.along[i]+normal*h.normal[i]));
  }
});

test("Stir refuses missing sugar, spoon, seat, wrong level and a second owner",()=>{
  const busy=new Map(),state={sugar:true,spoon:true,fill:.84};
  for(const key of ["seat","cup","sugar","spoon"]){
    assert.equal(reservePour("stir","Dorian",busy,{...state,[key]:false}),null);
  }
  assert.equal(reservePour("stir","Dorian",busy,{...state,fill:0}),null);
  const first=reservePour("stir","Dorian",busy,state);
  assert.equal(reservePour("stir","Vesper",busy,state),null);
  assert.equal(reservePour("tea","Vesper",busy),null);
  first.release();
  const second=reservePour("stir","Vesper",busy,state);
  first.release();
  assert.equal(busy.get("tea"),second);
  second.release();
  assert.equal(busy.size,0);
});

test("Interrupt, rewind and switch actors without duplicating the drink or leaving a spoon",()=>{
  const root=new Scene(),room=pourRoom(root,()=>{});
  const setting=root.children[0], [,jug,cup,flow,spoon,sugar]=setting.children;
  const first=room.reserve("stir","Vesper");
  assert.ok(first && !jug.visible && spoon.visible && sugar.visible);
  assert.equal(cup.children.at(-1).scale.y,.84);
  room.draw("stir",3.4);
  const middle=spoon.position.clone();
  room.draw("stir",6.8);
  assert.equal(sugar.visible,false);
  room.draw("stir",3.4);
  assert.ok(sugar.visible && !flow.visible);
  near(spoon.position.distanceTo(middle),0);
  first.release();
  assert.equal(setting.visible,false);
  const next=room.reserve("tea","Dorian");
  assert.ok(next && jug.visible && !spoon.visible && !sugar.visible);
  assert.equal(cup.children.at(-1).visible,false);
  next.release();
  setting.remove(spoon);
  assert.equal(room.reserve("stir","Vesper"),null);
});
