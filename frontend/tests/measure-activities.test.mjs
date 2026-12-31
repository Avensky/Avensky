import test from "node:test";
import assert from "node:assert/strict";
import { Box3, Scene, Vector3 } from "three";
import { measureState, measureTake, scaleTop } from "../previews/home-greetings/measure-motion.mjs";
import { measureRoom } from "../previews/home-greetings/measure-room.mjs";
import { boardTop, pepperRadius } from "../previews/home-greetings/produce-motion.mjs";
import { sandwichRoom } from "../previews/home-greetings/sandwich-room.mjs";
import { produceRoom } from "../previews/home-greetings/produce-room.mjs";
import { partnerPose, handTarget, expression } from "../previews/home-greetings/motion.mjs";
import { suite } from "../previews/home-greetings/joint-audit.mjs";

const near=(x,y)=>assert.ok(Math.abs(x-y)<1e-6,x+" differs from "+y);
function setup(locks=new Map()){
  const scene=new Scene(),station=measureRoom(scene,locks),root=scene.children[0];
  const item=name=>root.getObjectByName(name);
  return {scene,station,root,item,locks};
}

test("Weighing has distinct audit jobs and bounded playback",()=>{
  const jobs=suite({measure:measureTake});
  assert.deepEqual(jobs.map(j=>j.label),["Measure ingredients · Vesper","Measure ingredients · Dorian"]);
  assert.deepEqual(measureState(-1),measureState(0));
  assert.deepEqual(measureState(12),measureState(11));
});

for(const [role,hero] of ["Dorian","Vesper"].entries()){
  test(hero+" transfers only one pepper at a time and releases over the platform",()=>{
    const {root,station,item}=setup(),ticket=station.reserve(hero),sign=role?-1:1;
    const pose=t=>partnerPose("measure",t,role);
    const hand=(p,right)=>handTarget(p,right,role?1.36:1.46,.58,.05);
    const history=[[],[]],last=[],bounds=new Box3();
    for(let i=0;i<=measureTake.duration*60;i++){
      const t=i/60,p=pose(t),{right,left}=p.measure;
      assert.ok(ticket.draw(t));
      root.updateMatrixWorld(true);
      assert.ok(right.z-left.z>2*pepperRadius);
      assert.equal(right.wrap*left.wrap,0);
      assert.deepEqual(p.feet,[[0,0,0],[0,0,0]]);
      assert.ok(Object.values(expression(p)).every(v=>v>=0 && v<=1));
      for(const [index,q] of [right,left].entries()){
        const fruit=item(index?"goldPepper":"pepper"),at=fruit.getWorldPosition(new Vector3());
        near(at.x,q.x*sign);
        near(at.y,q.y);
        near(at.z,q.z*sign);
        if(last[index])assert.ok(last[index].distanceTo(at)<.006);
        last[index]=at;
        if(history[index].at(-1)!==q.owner)history[index].push(q.owner);
        bounds.setFromObject(fruit);
        assert.ok(bounds.min.y>=boardTop-1e-6);
        if(Math.abs(q.z)<.111+pepperRadius)assert.ok(bounds.min.y>=scaleTop-1e-6);
        if(q.owner==="board")near(bounds.min.y,boardTop);
        else if(q.owner==="scale")near(bounds.min.y,scaleTop);
        else{
          const key=hand(p,!index),[x,y,z]=key.palm;
          assert.equal(q.grip,1);
          assert.equal(key.wrap,1);
          near(Math.hypot(x-q.x,z-q.z),role?.06074:index?.067585:.06622);
          near(y,q.y);
        }
      }
    }
    assert.deepEqual(history,[["board","right","scale"],["board","left","scale"]]);
    for(const right of [false,true])assert.deepEqual(hand(pose(0),right),hand(pose(11),right));
    ticket.release();
  });
}

test("Scale settles after release and the digits rewind without double counting",()=>{
  const {station,root}=setup(),ticket=station.reserve("Vesper");
  const bars=root.getObjectsByProperty("name","segment");
  for(const [time,grams,masks] of [[0,0,[0,0,63]],[3.8,0,[0,0,63]],[4.1,120,[6,91,63]],
    [9.4,120,[6,91,63]],[11,255,[91,109,109]],[5,120,[6,91,63]],[11,255,[91,109,109]]]){
    assert.ok(ticket.draw(time));
    assert.equal(measureState(time).grams,grams);
    for(const [i,mask] of masks.entries()){
      const actual=bars.slice(7*i,7*i+7).reduce((n,b,k)=>b.visible?n|(1<<k):n,0);
      assert.equal(actual,mask);
    }
  }
});

test("Busy hands, missing fixtures and occupied ingredients deny the whole claim",()=>{
  for(const key of ["scale","board","island","pepper","goldPepper"]){
    const {station,item,locks}=setup();
    locks.set(key,"other");
    assert.equal(station.reserve("Vesper"),null);
    assert.deepEqual([...locks],[[key,"other"]]);
    locks.clear();
    item(key).removeFromParent();
    assert.equal(station.reserve("Dorian"),null);
    assert.equal(locks.size,0);
  }
  const {station}=setup();
  for(const busy of ["leftBusy","rightBusy"])assert.equal(station.reserve("Vesper",{[busy]:true}),null);
  assert.equal(station.reserve("unfitted"),null);
});

test("Narrow approach blocks and late obstacles cancel at four headings",()=>{
  for(const heading of [0,Math.PI/2,Math.PI,3*Math.PI/2]){
    const {scene,station,root,locks}=setup(),obstacles=[];
    scene.rotation.y=heading;
    const ticket=station.reserve("Vesper",{obstacles});
    ticket.draw(7.8);
    const world=root.localToWorld(new Vector3(.36,.96,-.437));
    const {x,z}=root.worldToLocal(world);
    obstacles.push({x,z,radius:.012});
    assert.equal(ticket.draw(7.9),false);
    assert.equal(root.visible,false);
    assert.equal(locks.size,0);
    assert.equal(station.reserve("Dorian",{obstacles}),null);
  }
});

test("Lost platform, hidden pepper or conflicting claim interrupts without stealing it back",()=>{
  for(const loss of ["moved","displaced","hidden","taken"]){
    const {station,item,locks}=setup(),ticket=station.reserve("Vesper");
    ticket.draw(8.3);
    if(loss==="moved")item("platform").position.x+=.12;
    if(loss==="displaced")item("pepper").position.z+=.09;
    if(loss==="hidden")item("goldPepper").visible=false;
    if(loss==="taken")locks.set("scale","other");
    assert.equal(ticket.draw(8.4),false);
    assert.deepEqual([...locks],loss==="taken"?[["scale","other"]]:[]);
  }
});

test("Interrupt either arm, rewind the scale and leave a later island reservation intact",()=>{
  const a=setup(),b=setup(a.locks),sandwich=sandwichRoom(new Scene(),a.locks);
  const wash=produceRoom(new Scene(),a.locks);
  for(const t of [1.2,2.4,3.8,4.6,6.2,8,9.35,10.6]){
    const ticket=a.station.reserve("Dorian");
    ticket.draw(t);
    for(const room of [b.station,wash,sandwich])assert.equal(room.reserve("Vesper"),null);
    ticket.release();
    near(a.item("pepper").position.z,.29);
    near(a.item("goldPepper").position.z,-.29);
    const next=b.station.reserve("Vesper");
    ticket.release();
    assert.equal(ticket.draw(9),false);
    assert.equal(a.locks.get("island"),next);
    next.release();
    assert.equal(a.locks.size,0);
  }
});
