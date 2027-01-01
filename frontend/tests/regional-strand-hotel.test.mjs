import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { BufferGeometry, Float32BufferAttribute, Group, Mesh, Raycaster, Vector3 } from "three";
import { hotelDel, hotelDelYaw, hotelPoint, hotelBallroom } from "../src/worldBuilder/roads/hotelDel.ts";
import { strandShoreDistance } from "../src/worldBuilder/roads/strandShore.ts";
import { createHotelDelLandmark } from "../src/world/hotelDelLandmark.ts";
import plates from "../src/game/qa/hotelDelViews.json" with {type:"json"};

function coastalGround(y) {
  const geometry = new BufferGeometry(), [x,z] = hotelDel.point;
  geometry.setAttribute("position",new Float32BufferAttribute([
    x-160,y,z-160, x+160,y,z-160, x-160,y,z+160, x+160,y,z+160,
  ],3));
  return {layer:5,geometry};
}

test("historic hotel faces southeast between Orange and the Pacific on mapped land",()=>{
  const site=hotelDel.point;
  for(const p of [...hotelDel.footprint,...hotelDel.courtyard,...hotelDel.features.map(f=>f.point)]) {
    assert.ok(strandShoreDistance(...p)<-40);
    assert.ok(Math.hypot(p[0]-site[0],p[1]-site[1])<95);
  }
  const [tower,crown,veranda]=hotelDel.features.map(f=>f.point);
  assert.ok(tower[0]<crown[0] && tower[1]>crown[1]);
  assert.ok(veranda[0]>site[0] && veranda[1]>site[1]);
  assert.deepEqual(hotelPoint(0,0),site);
});

test("exterior is seated on streamed relief with a low garden and high Ballroom roof",()=>{
  const root=new Group(),hotel=createHotelDelLandmark(root),[x,z]=hotelDel.point;
  const ground=coastalGround(4);
  hotel.replace(x,z,[]);hotel.replace(x+3000,z,[ground]);
  assert.equal(root.children.length,0);
  hotel.replace(x,z,[ground]);
  const shell=root.children[0];
  assert.ok(shell instanceof Mesh);assert.deepEqual(shell.position.toArray(),[x,4,z]);
  assert.equal(shell.rotation.y,hotelDelYaw);
  assert.ok(shell.geometry.getAttribute("position").count<13000,"one bounded exterior mesh");
  // Trace above the local roof and the open courtyard with the same material
  // used in Free Drive. The decorative scene object itself ignores hit tests.
  const probe=new Mesh(shell.geometry,shell.material),ray=new Raycaster();
  const heightAt=(x,z)=>{
    ray.set(new Vector3(x,60,z),new Vector3(0,-1,0));
    return ray.intersectObject(probe)[0]?.point.y;
  };
  assert.ok(Math.abs(heightAt(hotelBallroom.x,hotelBallroom.z)-hotelBallroom.height)<.01);
  assert.ok(heightAt(0,0)>0 && heightAt(0,0)<1.3,"court is open to the sky");
  const raised=coastalGround(5);hotel.replace(x,z,[raised]);
  assert.equal(root.children[0],shell);assert.equal(shell.position.y,5);
  const disposed=[];
  shell.geometry.addEventListener("dispose",()=>disposed.push("geometry"));
  shell.material.addEventListener("dispose",()=>disposed.push("material"));
  hotel.replace(x+3000,z,[raised]);hotel.dispose();
  assert.equal(root.children.length,0);assert.deepEqual(disposed,["geometry","material"]);
  hotel.replace(x,z,[ground]);hotel.replace(x,z,[]);
  assert.equal(root.children.length,0);ground.geometry.dispose();raised.geometry.dispose();
});

test("all four vector plates regenerate from the same exterior mesh",()=>{
  assert.equal(plates.length,hotelDel.features.length);
  for(const {paths,pin} of plates) {
    assert.ok(paths.length>=15 && paths.length<80);
    assert.ok(pin[0]>8 && pin[0]<312 && pin[1]>8 && pin[1]<242);
    assert.ok(paths.every(([fill,d])=>/^#[0-9a-f]{6}$/.test(fill) && /^M[0-9., MZ]+Z$/.test(d)));
  }
  execFileSync(process.execPath,[new URL("../build-hotel-views.mjs",import.meta.url).pathname,"--check"]);
});
