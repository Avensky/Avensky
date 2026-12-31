import assert from "node:assert/strict";
import test from "node:test";
import { BufferGeometry, Color, Group, Matrix4, Mesh, MeshStandardMaterial, Vector3 } from "three";
import plan from "../../avenlab-server/src/world/palmStation.json" with {type:"json"};
import { createStationFleet } from "../src/world/stationFleet.ts";

const slots=plan.lot.cars;
// Keep the full lot within the 120 m streaming radius at the center.
// Measure the two approach views from its southernmost occupied bay.
const xs=slots.map(p=>p.x),zs=slots.map(p=>p.z);
const south=Math.max(...zs);
const x=(Math.min(...xs)+Math.max(...xs))/2,z=(Math.min(...zs)+south)/2;
const flush=()=>new Promise(resolve=>setImmediate(resolve));

// Numeric bounds with a deliberately offset pivot exercise the traffic
// loader's three material roles without a WebGL context or private GLBs.
function cache() {
  const users=new Set(),sources=new Map(),listeners=new Set();
  let released=0,ready=false;
  const api={
    subscribeFleetArt(fn) {listeners.add(fn);return ()=>listeners.delete(fn);},
    retainFleetArt(model,tier) {
      const key=model+tier;
      assert.ok(!users.has(key));
      users.add(key);
      return ()=>assert.ok(users.delete(key));
    },
    fleetArt(model,tier,version) {
      if(version===0) tier="seed";
      else if(!ready) tier="near";
      const key=model+tier;
      if(!sources.has(key)) {
        const scene=new Group();
        for(const role of ["paint","trim","glass"]) {
          const geo=new BufferGeometry().setFromPoints([new Vector3(-.6,.1,-2),new Vector3(1.4,1.6,2)]);
          const material=new MeshStandardMaterial({color:0x671835,transparent:role==="glass"});
          for(const item of [geo,material]) item.addEventListener("dispose",()=>released++);
          const part=new Mesh(geo,material);
          part.name=role;
          scene.add(part);
        }
        sources.set(key,scene);
      }
      return {scene:sources.get(key),tier};
    },
  };
  return {
    api,users,sources,listeners,
    publish() {ready=true;for(const fn of listeners) fn();},
    check() {
      assert.equal(released,0);
      for(const scene of sources.values()) {
        assert.equal(scene.getObjectByName("paint").material.color.getHex(),0x671835);
        assert.ok(scene.getObjectByName("glass").material.transparent);
      }
    },
  };
}

function inspect(root) {
  const result=new Map(),mat=new Matrix4(),color=new Color();
  for(const mesh of root.children.filter(m=>m.name==="park-ride-paint")) {
    assert.ok(mesh.isInstancedMesh && mesh.boundingSphere);
    for(let i=0;i<mesh.count;i++) {
      mesh.getMatrixAt(i,mat);
      mesh.getColorAt(i,color);
      const middle=new Vector3(.4,.1,0).applyMatrix4(mat);
      const car=slots.find(p=>Math.hypot(p.x-middle.x,p.z-middle.z)<.002);
      assert.ok(car && !result.has(car));
      assert.ok(Math.abs(car.y-middle.y)<.001);
      assert.ok(Math.abs(Math.cos(car.yaw)-mat.elements[10])<1e-6);
      result.set(car,color.getHex());
    }
  }
  assert.equal(result.size,slots.length);
  assert.equal(root.getObjectByName("park-ride-contact").count,slots.length);
  return result;
}

test("Park-and-ride streams one copy per civilian exterior and caps detail across occupied bays",async()=>{
  const root=new Group(),life=new AbortController(),art=cache();
  let imports=0;
  const fleet=createStationFleet(root,life.signal,async()=>{imports++;return art.api;});
  fleet.replace("palm-station",slots);
  fleet.tick(x+1000,z);
  assert.equal(imports,0);
  fleet.tick(x,z);
  await flush();
  assert.ok(fleet.tick(x,z));
  assert.match(fleet.summary(),new RegExp("medium=0 far=0 seed="+slots.length+"$"));
  assert.equal(root.children.length,4);
  const colors=inspect(root);
  assert.ok(new Set(colors.values()).size>=10);
  assert.ok(art.users.size<=8 && art.users.size>=4);
  art.publish();
  assert.ok(fleet.tick(x,z));
  assert.equal(fleet.summary(),"parked="+slots.length+" medium=12 far="+(slots.length-12)+" seed=0");
  assert.deepEqual(inspect(root),colors);
  assert.ok(root.children.length<=25);
  assert.ok(!fleet.tick(x+.1,z));
  fleet.replace("palm-station",slots.toReversed());
  assert.ok(fleet.tick(x,south+165));
  assert.deepEqual(inspect(root),colors);
  assert.equal(art.users.size,0);
  assert.equal(root.children.length,13);
  assert.equal(fleet.summary(),"parked="+slots.length+" medium=0 far=0 seed="+slots.length);
  assert.ok(fleet.tick(x,south+80));
  assert.equal(art.users.size,4);
  assert.deepEqual(inspect(root),colors);
  assert.match(fleet.summary(),/medium=0 far=[1-9]\d* seed=[1-9]\d*$/);
  assert.ok(fleet.tick(x+1000,z));
  assert.equal(art.users.size+root.children.length+art.listeners.size,0);
  fleet.tick(x,z);
  assert.equal(imports,1);
  assert.ok(root.children.length>0);
  fleet.replace("palm-station",[]);
  assert.equal(art.users.size+root.children.length+art.listeners.size,0);
  fleet.replace("palm-station",slots);
  fleet.tick(x,z);
  life.abort();
  assert.equal(art.users.size+root.children.length+art.listeners.size,0);
  art.check();
});

test("Stale fleet chunks and missing optional art cannot repopulate a retired sector",async()=>{
  for(const mode of ["abort","evict","missing"]) {
    const life=new AbortController(),root=new Group(),art=cache();
    const fleet=createStationFleet(root,life.signal,async()=>{
      if(mode==="missing") throw Error("unavailable");
      return art.api;
    });
    fleet.replace("palm-station",slots);
    fleet.tick(x,z);
    if(mode==="abort") life.abort();
    if(mode==="evict") fleet.replace("palm-station",[]);
    await flush();
    fleet.tick(x,z);
    assert.equal(art.users.size+root.children.length+art.listeners.size,0);
    life.abort();
  }
});
