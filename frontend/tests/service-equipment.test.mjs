import test from "node:test";
import assert from "node:assert/strict";
import {
  BufferAttribute, BufferGeometry, DoubleSide, Group, Mesh, MeshStandardMaterial, Texture, Vector3,
} from "three";
import { fitServiceGlass } from "../src/vehicles/tools/serviceGlass.ts";
import { serviceEquipment } from "../src/vehicles/tools/serviceEquipment.ts";
import { worldWorkEquipment } from "../src/vehicles/tools/worldWorkEquipment.ts";

const bucket = "stage-heavy-truck-03", garbage = "stage-garbage-truck";
// Sparse synthetic markers exercise the exact source guards without shipping
// the private vehicle. Position stamps are also used for the pivot checks.
function fixture(name, vertices, n, markers) {
  const geometry = new BufferGeometry(), p = new BufferAttribute(new Float32Array(vertices * 3), 3);
  geometry.setAttribute("position",p);
  geometry.setIndex(Array.from({length:n},(_,i) => i % vertices));
  for (const [i,x,y,z] of markers) p.setXYZ(i % vertices,x,y,z);
  const root = new Group(), mesh = new Mesh(geometry,new MeshStandardMaterial());
  mesh.name = name;
  root.add(mesh);
  return { mesh, root, geometry, p };
}

test("binary cab windows become tintable without changing cutouts or the shared source", () => {
  for (const [id,name,material,vertices,count,x,y,z] of [
    [bucket,"BigTruck002_BigTruck03Alpha_0","BigTruck03Alpha",63,186,-65.15874,-203.13802,212.43726],
    [garbage,"GarbageTruck01_GarbageTruck01Alpha_0","GarbageTruck01Alpha",38,90,113.68695,-319.76013,215.90132],
    ["stage-heavy-truck-02","BigTruck01_BigTruck02Alpha_0","BigTruck02Alpha",86,300,-88.06345,-264.56647,155.46861],
  ]) {
    const {root,mesh,p} = fixture(name,vertices,count,[[0,x,0,0],[count/2,0,y,0],[count-1,0,0,z]]);
    const original = mesh.material;
    Object.assign(original,{name:material,map:new Texture(),alphaTest:.5});
    const cutout = mesh.clone();
    cutout.name = "Cutout";
    root.add(cutout);
    assert.equal(fitServiceGlass("stage-van",root),undefined);
    const undo = fitServiceGlass(id,root);
    assert.ok(undo,id);
    assert.equal(mesh.material.userData.cabinWindow,true);
    assert.equal(mesh.material.transparent,true);
    assert.equal(mesh.material.depthWrite,false);
    assert.equal(mesh.material.alphaTest,0);
    assert.equal(mesh.material.side,DoubleSide);
    assert.equal(mesh.material.metalness,0);
    assert.equal(cutout.material,original);
    assert.equal(original.alphaTest,.5);
    assert.equal(fitServiceGlass(id,root),undefined);
    let disposed = false;
    mesh.material.addEventListener("dispose",()=>{disposed=true});
    undo();
    assert.equal(mesh.material,original);
    assert.ok(disposed);
    p.setX(0,x+1);
    assert.equal(fitServiceGlass(id,root),undefined);
  }
});

const rigs = [
  [bucket,"BigTruck002_BigTruck03_0",6704,15477,[
    [1485*3,47.352,442.2102,268.6533], [1765*3,-19.3063,-341.1067,298.0601],
    [4184*3,-104.3054,-105.7052,61.5921], [4838*3,39.3731,419.2242,344.5799],
  ]],
  [garbage,"GarbageTruck01_GarbageTruck01_0",6258,13338,[
    [232*3,-116.0763,382.5298,99.295], [1304*3,116.9234,370.1331,123.4208],
    [2432*3,-116.0763,437.0107,211.5206], [2462*3,-111.7947,364.3943,312.9291],
  ]],
];
const point = (node,y,z) => new Vector3(0,y,z).applyMatrix4(node.matrix);
for (const [id,...shape] of rigs) test(id+" mounts only for nearby motion and releases temporary hardware", () => {
  const {mesh,root,geometry} = fixture(...shape);
  const sibling = mesh.clone();
  const work = worldWorkEquipment(root, id, "b");
  const byte = id === bucket ? 61 : 128;
  const show = (pose, range) => work.update({id:"b",vehicle_id:id,work_pose:pose},range*range,1/60);
  show(byte,100);
  show(0,20);
  assert.equal(mesh.geometry,geometry);
  show(byte,100); // lose sight before joining an in-progress motion
  show(byte,20);
  assert.notEqual(mesh.geometry,geometry);
  assert.equal(sibling.geometry,geometry);
  if (id === bucket) {
    assert.ok(Math.abs(root.getObjectByName("Left pads").position.z+53.73)<1e-9);
    assert.equal(root.getObjectByName("Upper boom").rotation.x,0);
  } else assert.ok(Math.abs(root.getObjectByName("Refuse hopper").rotation.x - Math.PI/10)<1e-9);
  const shell = mesh.geometry;
  let disposed = 0;
  shell.addEventListener("dispose", () => disposed++);
  show(255,80);
  assert.equal(mesh.geometry,shell);
  show(255,100);
  assert.equal(disposed,1);
  assert.equal(mesh.geometry,geometry);
  assert.equal(mesh.children.length,0);
  show(255,80);
  assert.equal(mesh.geometry,geometry);
  show(255,10);
  for (let i=0; i<30; i++) show(0,10);
  assert.equal(mesh.geometry,geometry);
  show(255,10);
  work.reset();
  work.reset();
  assert.equal(mesh.geometry,geometry);
  assert.equal(mesh.children.length,0);
  mesh.name = "incompatible";
  worldWorkEquipment(root,id,"b").update({id:"b",vehicle_id:id,work_pose:255},10,1/60);
  assert.equal(mesh.geometry,geometry);
});

for (const [id,...shape] of rigs) test(id+" preserves the draw, follows its pins and returns to rest", () => {
  const {mesh,root,geometry,p} = fixture(...shape);
  const rig = serviceEquipment(id,root);
  assert.ok(rig);
  const part = name => root.getObjectByName(name);
  const moving = mesh.children.filter(child=>child.material===mesh.material);
  assert.equal(mesh.geometry.index.count + moving.reduce((n,m)=>n+m.geometry.attributes.position.count,0),geometry.index.count);
  assert.equal(serviceEquipment(id,root),undefined);
  const frames = [];
  for (let i=0;i<=400;i++) {
    const k = 200-Math.abs(200-i), t = k/200;
    rig.set(t);
    root.updateMatrixWorld(true);
    const snapshot=mesh.children.flatMap(o=>[...o.matrix.elements,o.visible?1:0]);
    assert.ok(snapshot.every(Number.isFinite));
    if(i<=200) frames.push(snapshot); else assert.deepEqual(snapshot,frames[k]);
    if (id===bucket) {
      const arm=part("Upper boom"), baskets=part("Level baskets");
      assert.ok(point(arm,416.242,348.661).distanceTo(point(baskets,416.242,348.661))<1e-7);
      assert.ok(point(arm,-297.655,322.757).distanceTo(point(part("Boom rod"),-297.655,322.757))<1e-7);
      assert.equal(baskets.rotation.x,0);
      if(t<=.24) assert.equal(arm.rotation.x,0);
      if(t>=.24) assert.ok(Math.abs(part("Left pads").position.z+53.73)<1e-7);
      if(t===1) assert.ok(Math.abs(baskets.position.z-183.035)<.01);
    } else {
      const gate=part("Refuse hopper");
      assert.ok(point(gate,370.5,271.7).distanceTo(point(part("Hopper rods"),370.5,271.7))<1e-7);
      if(t===1) assert.ok(Math.abs(gate.rotation.x-Math.PI/5)<1e-7);
    }
  }
  rig.reset();
  assert.equal(mesh.geometry,geometry);
  assert.equal(mesh.children.length,0);
  p.setX(shape[3][0][0]%p.count,0);
  assert.equal(serviceEquipment(id,root),undefined);
});
