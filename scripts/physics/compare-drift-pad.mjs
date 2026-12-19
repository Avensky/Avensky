// Pair the fixed-weather server replays by cable duration and steering sign.
import assert from "node:assert/strict";
import {createInterface} from "node:readline";

const cases=new Map();
for await (const line of createInterface({input:process.stdin})) {
  if (!line.startsWith("PAD_RECOVERY ")) continue;
  const row=JSON.parse(line.slice("PAD_RECOVERY ".length));
  if (row.startS===0) continue;
  assert.equal(row.startS,90);
  assert.ok([3,4].includes(row.pull) && Math.abs(Math.abs(row.steer)-0.34)<1e-6);
  assert.equal(typeof row.tagged,"boolean");
  assert.deepEqual(row.peakWaterLift,[0,0,0,0]);
  assert.ok(Number.isSafeInteger(row.confirmed) && row.confirmed>30);
  assert.equal(row.lastContact.length,4);
  assert.ok(row.lastContact.every(tick=>Number.isSafeInteger(tick) && tick>0 && tick<=row.confirmed-30));
  const key=[row.pull,Math.sign(row.steer),row.tagged].join("/");
  assert.ok(!cases.has(key),"duplicate pad run "+key);
  cases.set(key,row);
}

for (const pull of [3,4]) for (const sign of [1,-1]) {
  const get=tagged=>{
    const key=[pull,sign,tagged].join("/");
    assert.ok(cases.has(key),"missing pad run "+key);
    return cases.get(key);
  };
  const plain=get(false), pavement=get(true);
  console.log(JSON.stringify({pull,steer:pavement.steer,
    plainRecoveryTick:plain.confirmed,pavementRecoveryTick:pavement.confirmed,
    recoveryDeltaTicks:pavement.confirmed-plain.confirmed,
    lastRearContactDeltaTicks:Math.max(...pavement.lastContact.slice(2))-Math.max(...plain.lastContact.slice(2)),
  }));
}
