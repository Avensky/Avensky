import assert from "node:assert/strict";
import test from "node:test";
import { setImmediate } from "node:timers/promises";
import { BoxGeometry, Group, Matrix4, MeshStandardMaterial, Vector3 } from "three";
import { avenuePaint, palmLampSites } from "../src/world/palmAvenue.ts";
import { palmWest, onPalmWest } from "../src/world/palmWest.ts";
import { palmStreets } from "../src/world/palmStreets.ts";
import { onPalmStreet } from "../src/world/palmWestSurface.ts";
import { onPalmBranch } from "../src/world/palmLoop.ts";
import { onNorthDeck } from "../src/world/palmNorth.ts";

const pack="/models/staging-evaluation/world/street-props/exterior-props-library.glb";
globalThis.__STAGING_ASSET_RELEASE__={id:"test",paths:{[pack]:true}};
const { createPalmStreetlights }=await import("../src/world/palmStreetlights.ts");
delete globalThis.__STAGING_ASSET_RELEASE__;

function build(t,builder) {
  const layers=builder();
  t.after(()=>layers.forEach(({geometry})=>geometry.dispose()));
  return layers;
}

test("The selected lamp stays on the curb, clear of asphalt, bike crossings and ramp cuts",t=>{
  for(const [builder,minimum] of [[palmWest,65],[palmStreets,200],[avenuePaint,18]]) {
    const sites=palmLampSites(build(t,builder));
    assert.ok(sites.length>=minimum);
    for(const {x,y,z,dx,dz} of sites) {
      assert.ok(Number.isFinite(x+y+z));
      assert.equal(Math.hypot(dx,dz),1);
      assert.ok(!onPalmStreet(x,z) && !onPalmWest(x,z) && !onPalmBranch(x,z) && !onNorthDeck(x,z));
      if(x>6884 && x<6986) assert.ok(z<14661);
    }
  }
});

test("Cancelled lamp loads cannot insert a late model into a new drive",async t=>{
  const root=new Group(),life=new AbortController();
  let disposed=0;
  const lamps=createPalmStreetlights(root,life.signal,async()=>({dispose() { disposed++; }}));
  lamps.replace("palm-crossing",build(t,avenuePaint));
  lamps.tick(6930,14640,0,1);
  life.abort();
  await setImmediate();
  assert.equal(disposed,1);
  assert.equal(root.children.length,0);
});

test("Street lamps use one real model batch and at most four live pools at night",async t=>{
  const root=new Group(),life=new AbortController();
  t.after(()=>life.abort());
  const geometry=new BoxGeometry(),frame=new MeshStandardMaterial(),glass=new MeshStandardMaterial();
  let loaded=0,disposed=0;
  const lamps=createPalmStreetlights(root,life.signal,async()=>{
    loaded++;
    return { geometry,frame,glass,dispose() { disposed++; geometry.dispose(); frame.dispose(); glass.dispose(); } };
  });
  const crossing=build(t,avenuePaint);
  lamps.replace("palm-crossing",crossing);
  lamps.tick(6930,14640,0,1);
  assert.equal(root.children.length,0);
  await setImmediate();
  assert.ok(lamps.tick(6930,14640,1,1));
  const batch=root.children.find(c=>c.isInstancedMesh);
  const pools=()=>root.children.filter(c=>c.isSpotLight);
  assert.ok(batch.count>20 && batch.count<=96);
  assert.equal(pools().length,4);
  assert.ok(pools().some(light=>light.intensity>0 && light.position.y>light.target.position.y));
  assert.ok(glass.emissiveIntensity>1);
  const base=new Vector3(),matrix=new Matrix4();
  for(let i=0;i<batch.count;i++) {
    batch.getMatrixAt(i,matrix);
    const {x,z}=base.setFromMatrixPosition(matrix);
    assert.ok(!onNorthDeck(x,z) && !onPalmBranch(x,z));
  }
  assert.equal(lamps.tick(6930,14640,2,1),false);
  assert.ok(lamps.tick(6930,14640,3));
  assert.equal(glass.emissiveIntensity,0);
  assert.equal(pools().length,0);
  assert.equal(root.children[0],batch);
  lamps.replace("palm-crossing",[]);
  lamps.tick(6930,14640,4,1);
  assert.equal(batch.count,0);
  assert.equal(pools().length,0);
  life.abort();
  assert.equal(root.children.length,0);
  assert.equal(loaded,1);
  assert.equal(disposed,1);
});

test("A broken private mesh cannot create a stand-in, orphan light or retry storm",async t=>{
  const root=new Group(),life=new AbortController();
  t.after(()=>life.abort());
  const fetch=t.mock.method(globalThis,"fetch",async()=>new Response(new Uint8Array(26424),{status:206}));
  const lamps=createPalmStreetlights(root,life.signal);
  lamps.replace("palm-crossing",build(t,avenuePaint));
  lamps.tick(6900,14642,0,1);
  await setImmediate();
  assert.equal(fetch.mock.callCount(),1);
  const [url,options]=fetch.mock.calls[0].arguments;
  assert.equal(url,"/__staging-assets/test"+pack);
  assert.equal(options.headers.Range,"bytes=22743836-22770259");
  assert.equal(lamps.tick(6900,14642,1,1),false);
  assert.equal(root.children.length,0);
  assert.equal(fetch.mock.callCount(),1);
});
