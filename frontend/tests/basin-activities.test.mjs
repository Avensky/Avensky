import test from "node:test";
import { Group } from "three";
import { basinRoom } from "../previews/home-greetings/basin-room.mjs";
import assert from "node:assert/strict";
import { brushDock, brushFrame, basinTakes, basinStation, spout, towelTop, rimHeight } from "../previews/home-greetings/basin-motion.mjs";
import { rinseWater, brushProp, handleThumb, partnerPose, handTarget } from "../previews/home-greetings/motion.mjs";
import { suite } from "../previews/home-greetings/joint-audit.mjs";

test("Changing actions or actors releases only the selected fixture",()=>{
  const station=basinStation(), props=new Set(["basin","tap","towel"]);
  for(const [id,part] of [["wash","tap"],["dry","towel"],["wash","basin"]]){
    const missing=new Set(props);
    missing.delete(part);
    assert.equal(station.reserve(id,"Vesper",missing),null);
  }
  const a=station.reserve("wash","Vesper",props);
  assert.equal(a.item,"tap");
  assert.equal(station.reserve("dry","Dorian",props),null);
  a.release();
  const b=station.reserve("dry","Dorian",props);
  assert.equal(b.item,"towel");
  a.release();
  assert.equal(station.reserve("wash","Vesper",props),null);
  b.release();
  assert.ok(station.reserve("wash","Vesper",props));
});

test("Each action is scanned solo on both actors with distinct cache keys",()=>{
  const jobs=suite(basinTakes);
  assert.equal(new Set(jobs.map(j=>j.label)).size,2*Object.keys(basinTakes).length);
  for(const id in basinTakes){
    assert.deepEqual(jobs.filter(j=>j.id===id && j.take.solo).map(j=>j.partner),["Vesper","Dorian"]);
  }
});

for (const [id,take] of Object.entries(basinTakes)) for(const role of [0,1]){
  test(id+" / "+(role?"Vesper":"Dorian")+" has repeatable returns, clearance and timed contact",()=>{
    const pose=t=>partnerPose(id,t,role);
    const sample=(t,right)=>handTarget(pose(t),right,role?1.36:1.49,role?.55:.61,.051);
    let pulses=0,flowing=false;
    for(let frame=0;frame<=Math.round(take.duration*60);frame++){
      const t=frame/60, {flow}=pose(t);
      if(flow>0 && !flowing)pulses++;
      flowing=flow>0;
      for(const right of [true,false]){
        const {palm:[x,y,z],normal}=sample(t,right);
        assert.ok((right?z:-z)>.019);
        assert.ok(x<.258 || y>rimHeight+.035);
        assert.ok(x<.27 || id!=="dry" || y>=towelTop+.024);
        if(flow>.95 && id==="wash")assert.ok(Math.abs(x-spout)<.032 && Math.abs(z)<.06 && y<1.1);
        if(flow>.95 && (id==="rinse" || id==="facewash"))assert.ok(Math.abs(x-spout)<.02 && Math.abs(z)<.072 && normal[1]>.9);
        if(id==="dry" && y<towelTop+.027 && x>.325)assert.ok(normal[1]<-.99);
        assert.ok(Math.hypot(...sample(t+1/60,right).palm.map((v,i)=>v-[x,y,z][i]))<.022);
      }
    }
    assert.equal(pulses,id==="wash"?2:(id==="rinse" || id==="facewash")?1:0);
    assert.equal(pose(take.duration).flow,0);
    for(const right of [true,false]){
      const before=sample(0,right);
      const peak=sample(2.84,right);
      assert.deepEqual(sample(take.duration,right),before);
      assert.deepEqual(sample(2.84,right),peak);
      if(id==="dry")assert.ok(Math.abs(peak.palm[1]-towelTop-.025)<.002);
      else if(id==="wash")assert.ok(Math.abs(peak.palm[2])<.024);
      else if(id==="brush" && right)assert.ok(peak.palm[1]>1.32);
    }
  });
}

test("A missing brush blocks only brushing, and interruption releases the kit",()=>{
  const station=basinStation(),parts=new Set(["basin","tap","towel"]);
  assert.equal(station.reserve("brush","Dorian",parts),null);
  const wash=station.reserve("wash","Vesper",parts);
  parts.add("brush");
  assert.equal(station.reserve("brush","Dorian",parts),null);
  wash.release();
  const first=station.reserve("brush","Dorian",parts);
  assert.equal(first.item,"brush");
  assert.equal(station.reserve("dry","Vesper",parts),null);
  first.release();
  const next=station.reserve("brush","Vesper",parts);
  first.release();
  assert.equal(station.reserve("brush","Dorian",parts),null);
  assert.equal(next.hero,"Vesper");
  next.release();
});

test("Thumb opposes the fingers on the shaft without changing the tray grip",()=>{
  for(const segment of [0,1]){
    const tray=handleThumb(segment,1);
    assert.deepEqual(handleThumb(segment,1,"service"),tray);
    const [forward,across,normal]=handleThumb(segment,1,"brush");
    assert.ok(forward>tray[0] && across<-.2 && normal>0 && normal<tray[2]);
  }
});

for(const role of [0,1]){
  test("Brush grip, tool clearance and lip stroke / "+(role?"Vesper":"Dorian"),()=>{
    const dock=brushFrame(brushDock);
    const distance=(a,b)=>Math.hypot(...a.map((v,i)=>v-b[i]));
    const dot=(a,b)=>a.reduce((v,x,i)=>v+x*b[i],0);
    const rewind=brushProp(4,role);
    let prior=brushProp(0,role),transfers=0,lo=0,hi=0;
    for(let i=0;i<=60*basinTakes.brush.duration;i++){
      const t=i/60, p=partnerPose("brush",t,role);
      const tool=brushProp(t,role);
      const right=handTarget(p,true,1.42,.58,.05);
      const left=handTarget(p,false,1.42,.58,.05);
      assert.equal(left.hook,0);
      assert.ok(Math.abs(dot(tool.shaft,tool.bristles))<1e-8);
      assert.ok(distance(tool.tip,prior.tip)<.025);
      assert.ok(distance(tool.center,prior.center)<.022);
      if(tool.held!==prior.held)transfers++;
      if(tool.held){
        assert.equal(right.hook,1);
        const grip=right.palm.map((v,j)=>v+.039*right.along[j]+.035*right.normal[j]);
        assert.ok(distance(tool.center,grip)<1e-8);
      }else{
        assert.deepEqual(tool.center,dock.center);
        assert.deepEqual(tool.shaft,dock.shaft);
      }
      for(let j=-9;j<=14;j++){
        const [x,y,z]=tool.center.map((v,k)=>v+.01*j*tool.shaft[k]);
        assert.ok(y>rimHeight+.02);
        const tapX=Math.max(.392,Math.min(.69,x));
        assert.ok(Math.hypot(x-tapX,y-1.238,z)>.032);
        assert.ok(Math.hypot(x-.392,y-1.203,z)>.044);
      }
      if(t>=3.12&&t<=7.55){
        const [x,y,z]=tool.tip;
        assert.ok(Math.abs(x-(role?.104:.145))<.001);
        assert.ok(Math.abs(y-(role?1.503:1.602))<.005);
        assert.ok(Math.abs(z)<.02);
        lo=Math.min(lo,z);
        hi=Math.max(hi,z);
      }
      prior=tool;
    }
    assert.equal(transfers,2);
    assert.ok(hi-lo>.032);
    assert.deepEqual(prior,brushProp(0,role));
    assert.deepEqual(brushProp(4,role),rewind);
  });
}

test("Rinse requires a working tap and cancellation cannot unlock the next user's basin",()=>{
  const station=basinStation(), items=new Set(["basin","tap"]);
  for(const part of items)assert.equal(station.reserve("rinse","Dorian",new Set([part])),null);
  const first=station.reserve("rinse","Dorian",items);
  assert.equal(first.item,"tap");
  assert.equal(station.reserve("wash","Vesper",items),null);
  first.release();
  const next=station.reserve("wash","Vesper",items);
  first.release();
  assert.equal(station.reserve("rinse","Dorian",items),null);
  next.release();
  assert.ok(station.reserve("rinse","Dorian",items));
});

for(const role of [0,1]){
  test("Rinse / "+(role?"Vesper":"Dorian")+" cups water, clears the spout and releases over the bowl",()=>{
    const sample=t=>partnerPose("rinse",t,role);
    const held=rinseWater(sample(3.31));
    const lip=role?[.272,1.388,0]:[.305,1.485,0];
    assert.ok(Math.hypot(...held.center.map((v,i)=>v-lip[i]))<.006);
    assert.ok(held.pool>.95);
    let previous=rinseWater(sample(0)),draining=0;
    for(let frame=0;frame<=504;frame++){
      const t=frame/60,p=sample(t),water=rinseWater(p);
      const {center,pool,leading,trailing,lip}=water;
      assert.ok(leading>=trailing && leading>=previous.leading && trailing>=previous.trailing);
      if(pool){
        const r=handTarget(p,true,1.42,.58,.05);
        const l=handTarget(p,false,1.42,.58,.05);
        assert.equal(r.palm[2],-l.palm[2]);
        assert.ok(r.palm[2]>= (role?.058:.064));
        assert.ok(Math.abs(r.palm[0]-center[0])<.033 && center[1]>r.palm[1]);
        assert.ok(Math.hypot(center[0]-spout,Math.max(0,1.187-center[1],center[1]-1.254))>.06);
        assert.ok(r.normal[1]>.67 && l.normal[1]>.67);
      }
      if(leading>trailing){
        draining++;
        assert.ok(lip[0]>.326 && lip[0]<spout-.024);
        assert.equal(pool+p.flow,0);
        assert.ok(p.pitch>.94);
        for(const right of [true,false])assert.ok(Math.abs(handTarget(p,right,1.42,.58,.05).palm[2])>.19);
      }
      previous=water;
    }
    assert.ok(draining>25);
    assert.equal(previous.trailing,1);
    assert.deepEqual(rinseWater(sample(3.31)),held);
    assert.equal(rinseWater(sample(0)).pool,0);
  });
}

for(const role of [0,1]){
  test("Wash face / "+(role?"Vesper":"Dorian")+" closes eyes, strokes both cheeks and releases outward",()=>{
    const pose=t=>partnerPose("facewash",t,role);
    const hand=(t,right)=>handTarget(pose(t),right,role?1.36:1.49,role?.55:.61,.051);
    assert.equal(pose(2.61).pool,1);
    assert.equal(pose(3.19).face.blink,1);
    assert.equal(pose(3.35).pool,0);
    assert.equal(pose(5.5).face.blink,0);
    for(let frame=0;frame<=456;frame++){
      const t=frame/60,p=pose(t),water=rinseWater(p);
      assert.equal(water.leading+water.trailing,0);
      if(water.pool)assert.ok(Math.hypot(water.center[0]-spout,Math.max(0,1.187-water.center[1],water.center[1]-1.254))>.06);
      for(const right of [true,false]){
        const {palm:[x,y,z],normal}=hand(t,right);
        assert.ok(Math.hypot(x-spout,z,Math.max(0,1.187-y,y-1.254))>.08);
        if(t>=3.31 && t<=4.94){
          assert.equal(p.face.blink,1);
          assert.ok(Math.abs(x-(role?.303:.347))<.004);
          assert.ok(Math.abs(y-(role?1.409:1.506))<.013);
          assert.ok(Math.abs(z)>=.073 && Math.abs(z)<.089);
          assert.ok(normal[0]<-.6 && normal[2]*z<0);
        }
      }
    }
    for(const right of [true,false]){
      const base=hand(3.31,right).palm,raised=hand(3.64,right).palm;
      assert.ok(raised[1]-base[1]>.018 && Math.abs(raised[2])>Math.abs(base[2])+.01);
      assert.ok(Math.abs(hand(5.34,right).palm[2])>.135);
      assert.ok(hand(6.12,right).normal[1]<0);
    }
  });
}

test("Face washing shares the basin, hides interrupted water and replays the same splash",()=>{
  const station=basinStation();
  for(const part of ["basin","tap"])assert.equal(station.reserve("facewash","Dorian",new Set([part])),null);
  const room=new Group(),basin=basinRoom(room,()=>{});
  const first=basin.reserve("facewash","Dorian");
  assert.equal(first.item,"tap");
  assert.equal(basin.reserve("mirror","Vesper"),null);
  const visibleWater=()=>{
    const points=[];
    room.traverse(m=>{
      if(m.material?.transparent && m.visible)points.push(m.position.toArray());
      if(m.isMesh)assert.ok([...m.position,...m.scale].every(Number.isFinite));
    });
    return points;
  };
  basin.draw("facewash",1.8,"Dorian");
  assert.equal(visibleWater().length,2);
  basin.draw("facewash",3.45,"Dorian");
  const splash=visibleWater();
  assert.equal(splash.length,4);
  basin.draw("facewash",6.17,"Dorian");
  assert.equal(visibleWater().length,4);
  basin.draw("facewash",3.45,"Dorian");
  assert.deepEqual(visibleWater(),splash);
  basin.draw("five",0,"Vesper");
  first.release();
  assert.deepEqual(visibleWater(),[]);
  const next=basin.reserve("rinse","Vesper");
  first.release();
  assert.equal(basin.reserve("facewash","Dorian"),null);
  next.release();
  assert.ok(basin.reserve("facewash","Dorian"));
});
