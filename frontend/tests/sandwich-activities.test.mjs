import test from "node:test";
import assert from "node:assert/strict";
import { Box3, Scene, Vector3 } from "three";
import { fillingTop, rackTop, roll, sandwichState, sandwichTake } from "../previews/home-greetings/sandwich-motion.mjs";
import { sandwichRoom } from "../previews/home-greetings/sandwich-room.mjs";
import { produceRoom } from "../previews/home-greetings/produce-room.mjs";
import { fridgeRoom } from "../previews/home-greetings/fridge-room.mjs";
import { partnerPose, handTarget, expression } from "../previews/home-greetings/motion.mjs";
import { suite } from "../previews/home-greetings/joint-audit.mjs";

const near=(x,y)=>assert.ok(Math.abs(x-y)<1e-6,x+" differs from "+y);
function setup(locks=new Map()){
  const scene=new Scene(),station=sandwichRoom(scene,locks),root=scene.children[0];
  const item=name=>root.getObjectByName(name);
  return {scene,station,root,item,locks,top:item("roll").parent};
}

test("Sandwich audit covers both fitted actors and clamps scrubbing",()=>{
  const jobs=suite({sandwich:sandwichTake});
  assert.deepEqual(jobs.map(j=>j.partner).sort(),["Dorian","Vesper"]);
  assert.equal(new Set(jobs.map(j=>j.label)).size,2);
  assert.deepEqual(sandwichState(-1),sandwichState(0));
  assert.deepEqual(sandwichState(100),sandwichState(sandwichTake.duration));
});

for(const [role,hero] of ["Dorian","Vesper"].entries()){
  test(hero+" lifts one roll with both hands and releases after the filling settles",()=>{
    const {station,root,top,item}=setup(),ticket=station.reserve(hero),sign=role?-1:1;
    const pose=t=>partnerPose("sandwich",t,role);
    const hands=p=>[true,false].map(right=>handTarget(p,right,role?1.36:1.46,.58,.05));
    const owners=[],bread=new Box3(),cheese=new Box3(),rack=new Box3();
    let previous;
    for(let frame=0;frame<=456;frame++){
      const t=frame/60,p=pose(t),q=p.sandwich;
      assert.equal(ticket.draw(t),true);
      root.updateMatrixWorld(true);
      assert.equal(root.getObjectsByProperty("name","roll").length,1);
      assert.equal(root.getObjectsByProperty("name","tomato").length,3);
      const at=top.getWorldPosition(new Vector3());
      near(at.x,q.x*sign);
      near(at.y,q.y);
      near(at.z,0);
      if(previous)assert.ok(previous.distanceTo(at)<.006);
      previous=at;
      bread.setFromObject(item("roll"));
      cheese.setFromObject(item("cheese"));
      rack.setFromObject(item("rack"));
      near(bread.min.y,q.y);
      near(rack.max.y,rackTop);
      near(cheese.max.y,fillingTop-.004*q.press);
      if(owners.at(-1)!==q.owner)owners.push(q.owner);
      if(q.owner==="rack"){
        near(q.x,roll.start);
        near(bread.min.y,rack.max.y);
      }else if(q.owner==="filling"){
        near(q.x,roll.end);
        near(bread.min.y,cheese.max.y);
      }else{
        assert.equal(q.grip,1);
        assert.equal(q.wrap,1);
        const [r,l]=hands(p);
        assert.equal(r.wrap,1);
        assert.equal(l.wrap,1);
        for(const [i,hand] of [r,l].entries()){
          const [x,y,z]=hand.palm;
          assert.ok(i?z<-roll.half:z>roll.half);
          near(Math.hypot(x-q.x,Math.abs(z)-roll.half),role?.06074:i?.067585:.06622);
          near(y-q.y,role?.026:.037);
        }
      }
      if(Math.abs(q.x-roll.start)<roll.radius+.043)assert.ok(bread.min.y>=rack.max.y-1e-6);
      assert.ok(bread.min.y>=cheese.max.y-1e-6);
      assert.deepEqual(p.feet,[[0,0,0],[0,0,0]]);
      assert.ok(Object.values(expression(p)).every(v=>v>=0 && v<=1));
    }
    assert.deepEqual(owners,["rack","both","filling"]);
    assert.equal(pose(1.9).grip,1);
    assert.equal(pose(4.95).grip,1);
    assert.equal(pose(5.59).grip,0);
    assert.deepEqual(hands(pose(0)),hands(pose(sandwichTake.duration)));
    ticket.draw(2.67);
    const lifted=top.position.clone();
    ticket.draw(4.96);
    assert.ok(item("cheese").parent.scale.y<1);
    ticket.draw(2.67);
    assert.ok(lifted.equals(top.position));
    near(item("cheese").parent.scale.y,1);
    ticket.release();
  });
}

test("Both hands and a clear board with every ingredient are required",()=>{
  for(const key of ["rack","board","roll","bottom","lettuce","cheese","tomato"]){
    const {station,item,locks}=setup();
    item(key).removeFromParent();
    assert.equal(station.reserve("Dorian"),null);
    assert.equal(locks.size,0);
  }
  const {station,locks}=setup();
  for(const options of [{leftBusy:true},{rightBusy:true}])
    assert.equal(station.reserve("Vesper",options),null);
  for(const name of ["board","island","roll","rack","bottom","lettuce","tomato","cheese"]){
    locks.set(name,"other");
    assert.equal(station.reserve("Dorian"),null);
    assert.deepEqual([...locks],[[name,"other"]]);
    locks.clear();
  }
});

test("Obstructions during carry cancel in four island headings",()=>{
  for(const heading of [0,Math.PI/2,Math.PI,3*Math.PI/2]){
    const {scene,station,root,locks}=setup(),obstacles=[];
    scene.rotation.y=heading;
    const ticket=station.reserve("Vesper",{obstacles});
    ticket.draw(3.18);
    const obstacle=root.localToWorld(new Vector3(.43,.94,.15));
    const {x,z}=root.worldToLocal(obstacle);
    obstacles.push({x,z,radius:.018});
    assert.equal(ticket.draw(3.19),false);
    assert.equal(root.visible,false);
    assert.equal(locks.size,0);
    assert.equal(station.reserve("Dorian",{obstacles}),null);
  }
});

test("Lost, hidden or displaced ingredients cancel without clearing a replacement claim",()=>{
  for(const loss of ["hidden","removed","moved","claimed"]){
    const {station,item,locks,root,top}=setup(),ticket=station.reserve("Dorian");
    ticket.draw(3.1);
    if(loss==="hidden")item("lettuce").visible=false;
    if(loss==="removed")item("bottom").removeFromParent();
    if(loss==="moved")item("cheese").position.x+=.08;
    if(loss==="claimed")locks.set("roll","other");
    assert.equal(ticket.draw(3.12),false);
    assert.equal(root.visible,false);
    near(top.position.y,rackTop);
    assert.deepEqual([...locks],loss==="claimed"?[["roll","other"]]:[]);
  }
});

test("Interrupted assembly frees the shared island and stale callbacks cannot take it back",()=>{
  const a=setup(),b=setup(a.locks),produce=produceRoom(new Scene(),a.locks);
  const fridge=fridgeRoom(new Scene(),a.locks);
  for(const t of [1.33,1.91,2.6,3.34,4.96,5.64,6.7]){
    const first=a.station.reserve("Dorian");
    first.draw(t);
    assert.equal(b.station.reserve("Vesper"),null);
    assert.equal(produce.reserve("Vesper"),null);
    assert.equal(fridge.reserve("groceries","Vesper"),null);
    first.release();
    near(a.item("cheese").parent.scale.y,1);
    const next=b.station.reserve("Vesper");
    next.draw(3.25);
    first.release();
    assert.equal(first.draw(2),false);
    assert.equal(a.locks.get("island"),next);
    next.release();
    const wash=produce.reserve("Dorian");
    assert.equal(a.station.reserve("Dorian"),null);
    wash.release();
    assert.equal(a.locks.size,0);
  }
});
