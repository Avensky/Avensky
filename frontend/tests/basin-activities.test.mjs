import test from "node:test";
import assert from "node:assert/strict";
import { basinTakes, basinStation, spout, towelTop, rimHeight } from "../previews/home-greetings/basin-motion.mjs";
import { partnerPose, handTarget } from "../previews/home-greetings/motion.mjs";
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
  assert.equal(new Set(jobs.map(j=>j.label)).size,4);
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
        if(flow>.95)assert.ok(Math.abs(x-spout)<.032 && Math.abs(z)<.06 && y<1.1);
        if(id==="dry" && y<towelTop+.027 && x>.325)assert.ok(normal[1]<-.99);
        assert.ok(Math.hypot(...sample(t+1/60,right).palm.map((v,i)=>v-[x,y,z][i]))<.022);
      }
    }
    assert.equal(pulses,id==="wash"?2:0);
    assert.equal(pose(take.duration).flow,0);
    for(const right of [true,false]){
      const before=sample(0,right);
      const peak=sample(2.84,right);
      assert.deepEqual(sample(take.duration,right),before);
      assert.deepEqual(sample(2.84,right),peak);
      if(id==="dry")assert.ok(Math.abs(peak.palm[1]-towelTop-.025)<.002);
      else assert.ok(Math.abs(peak.palm[2])<.024);
    }
  });
}
