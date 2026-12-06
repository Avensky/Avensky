import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createServer } from "vite";
import { decodeCompactSnapshot } from "../src/net/compactSnapshot.ts";
import { SnapshotDecoder } from "../src/net/snapshotDecoder.ts";

const fixture = JSON.parse(readFileSync(new URL("./fixtures/compact-snapshot-v3.json", import.meta.url),"utf8"));

test("only an attached Sierra gets a relative pose and release clears it on the next delta", () => {
  const frame=structuredClone(fixture.keyframe);
  frame.data[3][1][2]="sierra";
  const baseTiming=frame.data[6];
  frame.data[6]={...baseTiming,trailers:[[1,[24,-6,3]]]};
  const decoder=new SnapshotDecoder();
  const data=decoder.decode(frame).data;
  assert.deepEqual(data.entities[1].trailer,[24,-6,3]);
  assert.equal(data.entities[0].trailer,undefined);
  assert.deepEqual(data.server_timing,baseTiming);
  const clear=decoder.decode({...fixture.delta,patch:[1,64,0,[0,baseTiming]]});
  assert.equal(clear.data.entities[1].trailer,undefined);
  const wire=structuredClone(fixture.compact);
  wire.data[3][1][2]="sierra";
  for (const invalid of [[[1,[181,0,0]]], [[0,[1,0,0]]], [[1,[1,2]]], [[1,[0,0,0]],[1,[0,0,0]]], [[40,[0,0,0]]]]) {
    wire.data[6]={...baseTiming,trailers:invalid};
    assert.equal(decodeCompactSnapshot(wire),null);
  }
});

test("the reverse guide uses the actual deck center and interpolated angles follow truck time",async()=>{
  const vite=await createServer({server:{middlewareMode:true,hmr:false,ws:false},appType:"custom",logLevel:"error",optimizeDeps:{noDiscovery:true,include:[]}});
  try {
    const {useNetworkStore:net}=await vite.ssrLoadModule("/src/store/session/networkStore.ts");
    const {localTrailerPose}=await vite.ssrLoadModule("/src/world/trailerPose.ts");
    const {PhysicsInterpolationBuffer}=await vite.ssrLoadModule("/src/hooks/usePhysicsInterpolator.ts");
    const truck={id:"driver",room_id:7,vehicle_id:"sierra",position:[108,1.09,-281.66],rotation:[0,0,0,1],trailer:[0,0,0]};
    net.setState({connected:true,playerId:"driver",room_id:7,snapshot:{tick:1,entities:[truck]}});
    const pose=localTrailerPose();
    assert.ok(Math.abs(pose.z+289)<1e-6 && Math.abs(pose.x-108)<1e-6);
    const turn={...truck,trailer:[30,4,-2]};
    net.setState({snapshot:{tick:2,entities:[turn]}});
    assert.ok(localTrailerPose().x<106 && Math.abs(localTrailerPose().yaw-30)<.01);
    net.setState({room_id:8});
    assert.equal(localTrailerPose(),null);
    const buffer=new PhysicsInterpolationBuffer(()=>1000);
    buffer.setSnapshot("driver",truck,{tick:1,received_at_ms:1000});
    buffer.setSnapshot("driver",turn,{tick:2,received_at_ms:1000+1000/60});
    const mid=buffer.getInterpolated("driver",50,1050+500/60);
    assert.deepEqual(mid.trailer.map(Math.round),[15,2,-1]);
    buffer.setSnapshot("driver",{...truck,trailer:undefined},{tick:3,received_at_ms:1000+2000/60});
    assert.equal(buffer.getInterpolated("driver",0,1100).trailer,undefined);
  } finally {await vite.close();}
});
