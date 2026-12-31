// Feed the server's drift_brake_frs_turn_in log with AVENSKY_SKID_TRACE=1.
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {currentSkid,SkidTrail} from "../../frontend/src/vehicles/effects/skidTrail.ts";

const ids=["fl","fr","rl","rr"];
const turns=["3:negative","3:positive","4:negative","4:positive"];
const expected=new Set(turns.map(turn=>"dry:"+turn));
const expectWeather=process.argv.includes("--weather");
if (expectWeather) for (const turn of turns) expected.add("wet:"+turn);
for (const line of readFileSync(0,"utf8").split("\n")) {
  if (!line.startsWith("DRIFT_RECOVERY ")) continue;
  const {hz,steer,pull,confirmed,frames,weatherStartS,wetnessRange}=JSON.parse(line.slice("DRIFT_RECOVERY ".length));
  assert.equal(hz,60);
  assert.equal(frames.length,confirmed);
  assert.ok(Math.abs(Math.abs(steer)-.34)<1e-6);
  // Legacy dry-only logs predate weather telemetry.
  const wet=weatherStartS===90;
  if (wet && !expectWeather) continue;
  if (expectWeather || weatherStartS!==undefined) {
    assert.ok(weatherStartS===0 || wet);
    assert.ok(wetnessRange.length===2 && wetnessRange.every(Number.isFinite));
    if (wet) assert.ok(wetnessRange[0]>0 && wetnessRange[0]<=wetnessRange[1] && wetnessRange[1]<=1);
    else assert.deepEqual(wetnessRange,[0,0]);
  }
  const turn=(wet?"wet:":"dry:")+pull+":"+(steer<0?"negative":"positive");
  assert.ok(expected.delete(turn),"unexpected or duplicate "+turn);
  // The raw server receipt cutoff is measured at all 60 physics ticks,
  // independent of the packet cadence used to sample rubber below.
  const lastContact=Object.fromEntries(ids.map(id=>[id,0]));
  for (const [i,[,wheels]] of frames.entries()) {
    assert.deepEqual(wheels.map(w=>w.id).sort(),ids);
    for (const w of wheels) if (w.tire_contact) lastContact[w.id]=i+1;
  }
  for (const stride of [1,2]) for (let phase=0;phase<stride;phase++) {
    const trails=new Map();
    let clearedWhilePoseSliding=0;
    const marks=Object.fromEntries(ids.map(id=>[id,{segments:0,lastTick:0}]));
    for (let i=phase;i<frames.length;i+=stride) {
      const [mask,wheels]=frames[i];
      // Hold the previous received pose for one packet. A sliding pose
      // must stop producing contacts the instant its own latest wheel clears.
      const previousWheels=i-stride>=phase?frames[i-stride][1]:wheels;
      for (const wheel of previousWheels) {
        const live=wheels.find(w=>w.id===wheel.id);
        const contact=currentSkid(mask,wheels,wheel);
        if (wheel.tire_contact && !live.tire_contact) {
          clearedWhilePoseSliding++;
          assert.equal(contact,null,"stale wheel "+wheel.id);
        }
        if (!contact) { trails.delete(wheel.id); continue; }
        const trail=trails.get(wheel.id)??new SkidTrail();
        trails.set(wheel.id,trail);
        if (trail.rubber(contact,(i+1)/hz,(i+1)*1000/hz)) {
          marks[wheel.id].segments++;
          marks[wheel.id].lastTick=i+1;
        }
      }
    }
    for (const id of ids) {
      assert.ok(marks[id].lastTick<=lastContact[id] && lastContact[id]<=confirmed-30,turn+" "+id);
    }
    for (const id of ["rl","rr"]) {
      assert.ok(marks[id].segments>0 && marks[id].lastTick<lastContact[id],
        "expected rear rubber followed by weaker scrub on "+turn+" "+id);
    }
    assert.ok(Math.max(marks.fl.lastTick,marks.fr.lastTick)<Math.min(marks.rl.lastTick,marks.rr.lastTick),
      "front rubber persisted through rear recovery on "+turn);
    assert.ok(clearedWhilePoseSliding>0,"missing stale-pose release "+turn);
    console.log(JSON.stringify({turn,wetnessRange,confirmed,hz:hz/stride,phase,marks,lastContact,clearedWhilePoseSliding}));
  }
}
assert.equal(expected.size,0,"missing recovery traces: enable AVENSKY_SKID_TRACE and --nocapture");
