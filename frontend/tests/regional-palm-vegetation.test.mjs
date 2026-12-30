import test from "node:test";
import assert from "node:assert/strict";
import { BoxGeometry, Group, MeshBasicMaterial } from "three";
import { gardenBrush } from "../src/world/palmGarden.ts";
import { createPalmVegetation } from "../src/world/palmVegetation.ts";
import { palmCrossing } from "../src/world/palmCrossing.ts";
import { plantPlacements } from "../src/world/palmPlacements.ts";
import { palmVistas } from "../src/game/qa/palmVistas.ts";

function scene(t) {
  const root = new Group(), life = new AbortController(), requests = [];
  const shape = new BoxGeometry(1,2,1).translate(0,1,0);
  const mat = new MeshBasicMaterial(), part = {geometry:shape,material:mat};
  const planting = createPalmVegetation(root,life.signal,(signal,install)=>{
    requests.push({signal,load:(id,n=1)=>install(id,{parts:Array(n).fill(part)})});
  });
  t.after(()=>{life.abort();shape.dispose();mat.dispose();});
  const find = id=>root.getObjectByName("palm-avenue-"+id);
  return {root,life,requests,find,...planting};
}
const key="palm-crossing";
const visible = layers=>layers.reduce((n,{geometry:g})=>n+Math.min(g.drawRange.count,g.attributes.position.count),0);

test("A streamed garden always has one canopy, including permission denial, eviction and delayed loads", t=>{
  const s=scene(t), b=gardenBrush(17);
  b.palm([2,3,4],7);
  const layers=b.finish(), before=visible(layers);
  s.replace("other",layers);
  assert.equal(s.requests.length,0);
  s.replace(key,layers);
  s.tick(2,4,0);
  assert.equal(visible(layers),before);
  s.requests[0].load("palm");
  assert.equal(visible(layers),before);
  assert.ok(s.tick(2,4,10));
  assert.equal(visible(layers),0);
  const mesh=s.find("palm");
  assert.equal(mesh.count,1);
  const matrix=mesh.instanceMatrix.array;
  assert.deepEqual([matrix[12],matrix[14]],[2,4]);
  assert.ok(matrix[13]<3 && matrix[13]>=2.74);
  const previous = matrix.slice(4,7);
  s.tick(2,4,400);
  assert.notDeepEqual(matrix.slice(4,7),previous);
  assert.deepEqual([matrix[12],matrix[14]],[2,4]);
  s.requests[0].load("palmFar");
  s.tick(162,4,500);
  assert.equal(s.find("palmFar").count,1);
  assert.equal(mesh.count,0);
  assert.equal(visible(layers),0);
  s.tick(245,4,600);
  assert.equal(mesh.visible,false);
  assert.equal(visible(layers),before);
  s.tick(2,4,800);
  s.replace(key,[]);
  assert.ok(s.requests[0].signal.aborted);
  assert.equal(visible(layers),before);
  assert.equal(s.root.children.length,0);
  s.replace(key,layers);
  s.requests[0].load("bush");
  assert.equal(s.root.children.length,0);
  s.requests[1].load("palm");
  s.tick(2,4,900);
  s.life.abort();
  assert.equal(s.root.children.length,0);
  assert.equal(visible(layers),before);
  layers.forEach(l=>l.geometry.dispose());
});

test("The six closest private trees replace their photographed crowns and keep every source primitive", t=>{
  const s=scene(t), b=gardenBrush(93);
  for(let i=0;i<10;i++) b.tree([4*i,10,0],6);
  const layers=b.finish();
  s.replace(key,layers);
  s.requests[0].load("tree");
  s.tick(0,0,0);
  assert.equal(s.find("tree").count,10);
  s.requests[0].load("sycamore",2);
  s.tick(0,0,100);
  assert.deepEqual(s.root.children.map(m=>m.count),[4,6,6]);
  assert.deepEqual(s.root.children[1].instanceMatrix.array,s.root.children[2].instanceMatrix.array);
  assert.equal(visible(layers),0);
  s.tick(115,0,300);
  assert.equal(s.find("tree").count,10);
  assert.equal(s.find("sycamore").count,0);
  s.life.abort();
  layers.forEach(l=>l.geometry.dispose());
});

test("The bike underpass and both Palm approaches get bounded detailed greenery with motion disabled", t=>{
  const original = globalThis.matchMedia;
  globalThis.matchMedia = ()=>({matches:true});
  t.after(()=>{if(original)globalThis.matchMedia=original;else delete globalThis.matchMedia;});
  const s=scene(t), layers=palmCrossing();
  s.replace(key,layers);
  for(const id of ["palm","agave","tree","sycamore","bush","flower","sumac"])s.requests[0].load(id);
  assert.equal(plantPlacements(layers).length,1092);
  for(const vista of ["east","trail","garden","seat","side","return"]) {
    const [x,,z]=palmVistas[vista].eye;
    s.tick(x,z,100);
    const palms=s.find("palm");
    assert.ok(palms.count>0 && palms.count<=40,vista);
    assert.ok(s.find("flower").count>0 && s.find("flower").count<=48,vista);
    assert.equal(palms.instanceMatrix.array[4],0);
    const version=palms.instanceMatrix.version;
    s.tick(x,z,1000);
    assert.equal(palms.instanceMatrix.version,version);
  }
  s.life.abort();
  layers.forEach(l=>l.geometry.dispose());
});
