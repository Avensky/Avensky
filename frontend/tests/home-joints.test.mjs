import test from "node:test";
import assert from "node:assert/strict";
import { angle, twist, signedTwist, torsoDepth, tracker, limits } from "../previews/home-greetings/joint-check.mjs";
import { suite, scanTake, summary } from "../previews/home-greetings/joint-audit.mjs";
import { takes, cupTakes, diningTakes, serviceTake } from "../previews/home-greetings/motion.mjs";
import { lateTakes } from "../previews/home-greetings/late-motion.mjs";
import { sofaTakes } from "../previews/home-greetings/sofa-motion.mjs";

const x={x:1,y:0,z:0},y={x:0,y:1,z:0},zero={x:0,y:0,z:0};
function rotate({x,y,z},degrees) {
  const a=degrees*Math.PI/360, k=Math.sin(a);
  return {x:x*k,y:y*k,z:z*k,w:Math.cos(a)};
}
const neutral=rotate(x,0);
const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-5,a+" vs "+b);

test("Equivalent quaternions and wraparound do not trigger hand flips",()=>{
  close(angle(rotate(x,-179),rotate(x,179)),2);
  close(angle(rotate(y,87),rotate(y,447)),0);
  close(angle(neutral,rotate(y,180)),180);
  close(signedTwist(neutral,rotate(x,305),x),-55);
});

test("Isolate wrist roll from bend and remove the prepared hand orientation",()=>{
  close(twist(rotate(x,37),rotate(x,117),x),80);
  close(twist(neutral,rotate(y,72),x),0);
  close(twist(neutral,rotate(x,112),x),112);
  const k=Math.SQRT1_2;
  close(twist({x:0,y:k,z:0,w:k},{x:.5,y:.5,z:-.5,w:.5},x),90);
});

test("Moving torso follows a seated or reclining actor",()=>{
  close(torsoDepth({x:.117,y:.3,z:0},zero,y),33);
  close(torsoDepth({x:.3,y:0,z:.117},zero,x),33);
  assert.ok(torsoDepth({x:.32,y:.3,z:0},zero,y)<0);
});

test("A planted hand can still flag roll, a single jump or a bad return",()=>{
  const check=tracker();
  check.record("reachMiss","Left",0,1);
  check.record("wristRoll","Left",82,1);
  check.record("wristRoll","Left",111,1.25);
  check.record("wristRoll","Right",12,1.3);
  check.record("jointStep","Right knee",55,2.3);
  check.record("returnDrift","Left",25,4.1);
  const findings=check.result().findings;
  assert.deepEqual(findings.map(f=>[f.key,f.part,f.level,f.time,f.hits]),[
    ["wristRoll","Left",2,1.25,2],["jointStep","Right knee",2,2.3,1],["returnDrift","Left",1,4.1,1],
  ]);
  assert.throws(()=>check.record("handStep","Left",NaN,0),/Invalid/);
  for(const key in limits)assert.ok(limits[key][0]<limits[key][1]);
});

test("The full sweep covers all variants, both aisles and all nine sign pairings",()=>{
  const scenes={...takes,...sofaTakes,...lateTakes,...diningTakes,...cupTakes,service:serviceTake()};
  const jobs=suite(scenes);
  assert.equal(new Set(jobs.map(j=>j.id)).size,Object.keys(scenes).length);
  const get=id=>jobs.filter(j=>j.id===id).map(j=>j.take);
  assert.equal(get("service").length,54);
  for(const drink of ["coffee","water"]){
    const routes=get("service").filter(t=>t.drink===drink);
    for(const action of ["brew","table","pass","toast","offer","accept","decline"]){
      assert.deepEqual(routes.filter(t=>t.action===action).map(t=>t.count),action==="toast"?[2,3,4]:[1,2,3,4]);
    }
  }
  assert.equal(get("supper").length,6);
  for(const id of ["sleep","bedside"]) assert.deepEqual(get(id).map(t=>t.side),[1,-1]);
  assert.equal(new Set(get("showdown").flatMap(t=>t.throws.map(p=>p.moves.join("")))).size,9);
  assert.equal(suite(scenes,true).filter(j=>j.id==="dap").length,2);
});

test("Sampler includes exact final time, restores after faults and reports incomplete scans",async()=>{
  let restored=0;
  const times=[];
  const rig={seek:(_,t)=>t,probe:()=>({sample:(_,t,last)=>times.push([t,last]),
    report:()=>({frames:times.length,findings:[]})})};
  const options={fast:true,cancelled:()=>false,restore:()=>{restored++},progress:()=>{}};
  const job={id:"fixture",take:{duration:.041}};
  const run=()=>scanTake(job,[{name:"Test",rig}],options);
  const result=await run();
  assert.equal(times.length,4);
  assert.deepEqual(times.at(-1),[.041,true]);
  assert.ok(restored>0);
  assert.equal(summary([result],2).complete,false);
  assert.equal(summary([result]).actorFrames,4);
  restored=0;
  rig.seek=()=>{throw Error("Fixture failed")};
  await assert.rejects(run(),/Fixture failed/);
  assert.equal(restored,1);
  options.cancelled=()=>true;
  assert.equal(await run(),null);
  await assert.rejects(scanTake(job,[],options),/No actor/);
});
