import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { Group, Vector3 } from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { createServer } from "vite";
import { catalogBenchSeats, parkBenchSize, setback } from "../src/worldBuilder/props/parkBench.ts";
import { buildTrolleyStop } from "../src/worldBuilder/roads/trolleyStop.ts";

test("park bench slots follow catalog scale, facing and rotated station", async () => {
  const catalog = JSON.parse(await readFile("src/worldBuilder/props/stagingScenery.json","utf8"));
  assert.deepEqual(catalog.find(p=>p.id==="stage-prop-166").size,parkBenchSize);
  const block = buildTrolleyStop({ yaw:Math.PI/2,origin:[100,0,30] });
  for (const prop of block.props) {
    const seats = catalogBenchSeats(prop);
    assert.equal(seats.length,2);
    for (const seat of seats) {
      assert.ok(Math.abs(seat.feet[0]-prop.position[0]-setback)<.0001);
      assert.ok(Math.abs(seat.height-.485)<.001);
      assert.deepEqual(block.benches.find(s=>s.id===seat.id),seat);
    }
    assert.deepEqual(catalogBenchSeats({...prop,piece:"unfitted"}),[]);
    assert.deepEqual(catalogBenchSeats({...prop,size:[2,3,.5]}),[]);
  }
});

test("hero rigs sit, reverse, stand and release all joints on each type of bench", async t => {
  const server = await createServer({ configFile:false, server:{middlewareMode:true,hmr:false,ws:false},
    appType:"custom", logLevel:"error", optimizeDeps:{noDiscovery:true,include:[]} });
  t.after(()=>server.close());
  const { prepareBenchHero } = await server.ssrLoadModule("/src/vehicles/bus/busHero.ts");
  const types = new Map(buildTrolleyStop().benches.map(s=>[s.height,s]));
  assert.equal(types.size,3);
  for (const body of ["female","male"]) {
    const file = await readFile("tests/fixtures/villager-"+body+"-rig.json","utf8");
    const { scene:hero } = await new GLTFLoader().parseAsync(file,"");
    const parent = new Group(), rest = new Map(), position = hero.position.clone();
    parent.add(hero);
    hero.traverse(joint=>rest.set(joint,joint.quaternion.clone()));
    const at = name => parent.worldToLocal(hero.getObjectByName(name).getWorldPosition(new Vector3()));
    const ankle = at("foot_l").y;
    for (const {feet,yaw,height} of types.values()) {
      parent.position.fromArray(feet);
      parent.rotation.y=yaw;
      const actor=prepareBenchHero(hero,height);
      assert.ok(actor);
      const advance = (sit,seconds) => {
        const phase=actor.update(sit,seconds);
        const l=at("foot_l"),r=at("foot_r");
        assert.ok(Math.abs(Math.min(l.y,r.y)-ankle)<.012, "a boot stays planted");
        assert.ok(Math.max(l.y,r.y)-ankle<.067);
        return phase;
      };
      let previous=at("pelvis");
      for(let i=0;i<75;i++) {
        advance(true,1/60);
        const now=at("pelvis");
        assert.ok(now.distanceTo(previous)<.075);
        if(i===39) {
          advance(false,0);
          assert.ok(now.distanceTo(at("pelvis"))<1e-6);
          for(let k=0;k<9;k++) advance(false,1/60);
          for(let k=0;k<9;k++) advance(true,1/60);
          assert.ok(now.distanceTo(at("pelvis"))<1e-6);
        }
        previous=now;
      }
      assert.ok(at("pelvis").distanceTo(new Vector3(0,height+.10,-setback-.015))<1e-5);
      assert.equal(advance(true,1/60),0);
      for(let i=0;i<75;i++) advance(false,1/60);
      assert.equal(advance(false,0),1);
      assert.equal(actor.update(true,0,true),0);
      assert.equal(actor.update(false,0,true),1);
      actor.stop();
      assert.ok(hero.position.equals(position));
      for(const [joint,q] of rest) assert.ok(q.equals(joint.quaternion));
    }
  }
});
