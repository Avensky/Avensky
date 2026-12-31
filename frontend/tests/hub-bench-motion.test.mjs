import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { Group, Vector3 } from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { createServer } from "vite";
import { catalogBenchSeats, benchDesigns, parkBenchParts, setback } from "../src/worldBuilder/props/parkBench.ts";
import { buildTrolleyStop } from "../src/worldBuilder/roads/trolleyStop.ts";

test("park bench slots follow catalog scale, facing and rotated station", async () => {
  const catalog = JSON.parse(await readFile("src/worldBuilder/props/stagingScenery.json","utf8"));
  const fits=[[.4402,.038,2],[.4728,.065,3],[.4653,.1372,2]];
  const block = buildTrolleyStop({ yaw:Math.PI/2,origin:[100,0,30] });
  assert.equal(benchDesigns.length,3);
  for(const [i,{piece,size}] of benchDesigns.entries()){
    const [height,hip,count]=fits[i];
    assert.deepEqual(catalog.find(p=>p.id===piece).size,size);
    const pieces=block.props.filter(prop=>prop.piece===piece);
    assert.equal(pieces.length,2);
    for (const prop of pieces) {
      const seats = catalogBenchSeats(prop);
      assert.equal(seats.length,count);
      const direction=i===1?-1:1;
      for (const seat of seats) {
        assert.ok(Math.abs(seat.feet[0]-prop.position[0]-direction*(setback+.015+hip))<.0001);
        assert.equal(seat.height,height);
        assert.deepEqual(block.benches.find(s=>s.id===seat.id),seat);
        const u=direction*(prop.position[2]-seat.feet[2]);
        assert.ok(parkBenchParts(piece).some(([[x,y,z],[w,h,d]])=>
          Math.abs((y+h/2)*size[1]-height)<1e-5 &&
          Math.abs(hip-z*size[2])<=d*size[2]/2 && Math.abs(u-x*size[0])<w*size[0]/2));
      }
      assert.deepEqual(catalogBenchSeats({...prop,piece:"unfitted"}),[]);
      for(const bad of [[2,3,.5],[NaN,1,.5],[.6,1,.5],[2,1,.2]])
        assert.deepEqual(catalogBenchSeats({...prop,size:bad}),[]);
      const [scaled]=catalogBenchSeats({...prop,size:[1,.95*size[1],.95*size[2]],yaw:0});
      assert.ok(Math.abs(scaled.height-.95*height)<.00001);
      assert.ok(Math.abs(scaled.feet[2]-prop.position[2]-setback-.015-.95*hip)<.00001);
      assert.equal(scaled.feet[0],+prop.position[0].toFixed(5));
    }
  }
});

test("hero rigs sit, reverse, stand and release all joints on each type of bench", async t => {
  const server = await createServer({ configFile:false, server:{middlewareMode:true,hmr:false,ws:false},
    appType:"custom", logLevel:"error", optimizeDeps:{noDiscovery:true,include:[]} });
  t.after(()=>server.close());
  const { prepareBenchHero } = await server.ssrLoadModule("/src/vehicles/bus/busHero.ts");
  const types = new Map(buildTrolleyStop().benches.map(s=>[s.height,s]));
  assert.equal(types.size,5);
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
      for (const side of ["l","r"]) {
        const wrist=at("hand_"+side), knuckle=at("middle_01_"+side);
        const forward=knuckle.clone().sub(wrist).normalize();
        const across=at("index_01_"+side).sub(at("pinky_01_"+side));
        const palm=forward.clone().cross(across).normalize().multiplyScalar(side==="l"?1:-1);
        assert.ok(palm.y<-.94, "the resting palm faces the lap");
        const curl=forward.angleTo(at("middle_03_"+side).sub(at("middle_02_"+side)));
        assert.ok(curl>.1 && curl<.55, "fingers rest in a gentle curve");
        const hip=at("thigh_"+side), knee=at("calf_"+side);
        const thigh=hip.clone().lerp(knee,(knuckle.z-hip.z)/(knee.z-hip.z));
        assert.ok(Math.abs(knuckle.x-thigh.x)<.035 && knuckle.y-thigh.y>.075 &&
          knuckle.y-thigh.y<.125, "each hand stays just above its own thigh");
      }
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
