import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import test from "node:test";
import { Box3, BufferAttribute, BufferGeometry, DoubleSide, Group, Mesh, MeshStandardMaterial, Raycaster, Vector3 } from "three";
import { findGr86Wing, gr86WingPins, mountGr86Wing, otherGr86Wing } from "../src/vehicles/tools/gr86Wing.ts";
import { loadVehicleGeometry } from "../scripts/load-vehicle-geometry.mjs";
import { applyTrialPaint } from "../src/vehicles/cosmetics/trialFinish.ts";

const rz = "review-gr86-zn8-xeno-rz", wide = otherGr86Wing(rz);
const pandem = "review-gr86-zn8-pandem-v1";
const models = [rz, wide];
const parts = {
  [rz]: [
    ["GT86_1Wing1a_Paint_Geo_lodA_Wing1a_Paint_Geo_lodA_Toyo_ef75635",2895,14547],
    ["GT86_1Wing1a_Badge_Geo_lodA_Wing1a_Badge_Geo_lodA_Toyo_d6e6aff",112,216],
    ["GT86_1Wing1a_Base_Geo_lodA_Wing1a_Base_Geo_lodA_Toyota_35ff51a",48,120],
    ["GT86_1Wing1a_Carbon1_Geo_lodA_Wing1a_Carbon1_Geo_lodA__fbe42aa",653,3462],
    ["GT86_1Wing1a_Coloured_Geo_lodA_Wing1a_Coloured_Geo_lod_27ae233",1131,5604],
  ],
  [wide]: [
    ["GT86_1Wing1b_Paint_Geo_lodA_Wing1b_Paint_Geo_lodA_Toyo_2c745ac",2927,14835],
    ["GT86_1Wing1b_Badge_Geo_lodA_Wing1b_Badge_Geo_lodA_Toyo_b8a21e4",88,132],
    ["GT86_1Wing1b_Base_Geo_lodA_Wing1b_Base_Geo_lodA_Toyota_7e45caf",336,840],
    ["GT86_1Wing1b_Carbon1_Geo_lodA_Wing1b_Carbon1_Geo_lodA__695b640",753,3816],
    ["GT86_1Wing1b_Carbon2_Geo_lodA_Wing1b_Carbon2_Geo_lodA__5b6ed80",277,1248],
    ["GT86_1Wing1b_Coloured_Geo_lodA_Wing1b_Coloured_Geo_lod_b8193c9",1192,6156],
  ],
  [pandem]: [
    ["PANDEMWing3a_Paint_Geo_lodA_Wing3a_Paint_Geo_lodA_Toyo_4ded476",3141,16920],
    ["PANDEMWing3a_Base_Geo_lodA_Wing3a_Base_Geo_lodA_Toyota_8ce7882",24,60],
    ["PANDEMWing3a_Coloured_Geo_lodA_Wing3a_Coloured_Geo_lod_7292820",1813,7404],
  ],
};
function synthetic(id) {
  const root = new Group(), frame = new Group();
  frame.position.set(.02,.1,-.01);
  frame.rotation.x = Math.PI/2;
  root.add(frame);
  for (const [name,vertices,indices] of parts[id]) {
    const geometry = new BufferGeometry().setAttribute("position",new BufferAttribute(new Float32Array(vertices*3),3));
    const index = new Uint16Array(indices);
    if (id===pandem && name.includes("Paint")) index.fill(2143,11556);
    geometry.setIndex(new BufferAttribute(index,1));
    const mesh = new Mesh(geometry,new MeshStandardMaterial());
    mesh.name = name;
    frame.add(mesh);
  }
  return root;
}
function verifySwap(base, donor, id) {
  const other = otherGr86Wing(id);
  const stock = findGr86Wing(base,id), spare = findGr86Wing(donor,other);
  assert.ok(stock && spare);
  const stockGeometry = stock.deck.geometry;
  const stockMaterial = stock.deck.material;
  const removed = mountGr86Wing(base,id,"removed");
  assert.ok(removed && stock.wing.every(m=>!m.visible));
  assert.ok(stock.deck.visible && stock.deck.geometry===stockGeometry);
  removed(); removed();
  assert.ok(stock.wing.every(m=>m.visible));
  assert.equal(mountGr86Wing(base,id,other),undefined);
  assert.ok(stock.wing.every(m=>m.visible));
  const restore = mountGr86Wing(base,id,other,donor);
  assert.ok(restore && stock.wing.every(m=>!m.visible));
  const mounted = base.getObjectByName("gr86-shared-wing");
  assert.equal(mounted.children.length, spare.wing.length);
  base.updateWorldMatrix(true,true); donor.updateWorldMatrix(true,true);
  mounted.children.forEach((mesh,i)=>{
    const source = spare.wing[i];
    assert.ok(mesh!==source && source.visible && mesh.geometry===source.geometry && mesh.material===source.material);
    const a = new Vector3().setFromMatrixPosition(mesh.matrixWorld);
    const b = new Vector3().setFromMatrixPosition(source.matrixWorld);
    assert.ok(base.worldToLocal(a).distanceTo(donor.worldToLocal(b))<1e-6);
  });
  assert.equal(stock.deck.geometry,stockGeometry);
  assert.equal(stock.deck.material,stockMaterial);
  assert.equal(mountGr86Wing(base,id,other,donor),undefined);
  restore(); restore();
  assert.ok(stock.wing.every(m=>m.visible) && spare.wing.every(m=>m.visible));
  assert.equal(base.getObjectByName("gr86-shared-wing"),undefined);
}
test("GR86 removable wings keep the deck and donor owned independently",()=>{
  for(const id of models) {
    const base=synthetic(id),donor=synthetic(otherGr86Wing(id));
    base.position.set(3,4,5);base.rotation.y=.9;base.scale.setScalar(1.2);
    verifySwap(base,donor,id);
    const bad=synthetic(otherGr86Wing(id));
    bad.children[0].remove(bad.children[0].children[1]);
    assert.equal(mountGr86Wing(base,id,otherGr86Wing(id),bad),undefined);
    assert.ok(findGr86Wing(base,id));
    assert.equal(findGr86Wing(base,pandem),undefined);
    const duplicate=base.children[0].children[1].clone();
    base.add(duplicate);
    assert.equal(findGr86Wing(base,id),undefined);
  }
});

function verifyPandem(root){
  const fit=findGr86Wing(root,pandem);
  assert.ok(fit && fit.paintCut);
  const original=fit.deck.geometry, material=fit.deck.material;
  const snapshot=Array.from(original.index.array);
  const undo=mountGr86Wing(root,pandem,"removed");
  assert.ok(undo && fit.wing.every(m=>!m.visible));
  assert.ok(fit.deck.visible && fit.deck.material===material && fit.deck.geometry!==original);
  const copy=fit.deck.geometry;
  assert.equal(copy.index.count,11556);
  assert.deepEqual(Array.from(copy.index.array),snapshot.slice(0,11556));
  assert.deepEqual(Array.from(original.index.array),snapshot);
  let disposed=0;copy.addEventListener("dispose",()=>disposed++);
  undo();undo();
  assert.equal(disposed,1);
  assert.equal(fit.deck.geometry,original);
  assert.ok(fit.wing.every(m=>m.visible));
  assert.equal(mountGr86Wing(root,pandem,rz,synthetic(rz)),undefined);
}
test("Pandem removes only its isolated spoiler paint island, not the deck",()=>{
  const root=synthetic(pandem);
  verifyPandem(root);
  const fit=findGr86Wing(root,pandem);
  fit.deck.geometry.index.setX(0,2143);
  assert.equal(findGr86Wing(root,pandem),undefined);
  assert.equal(mountGr86Wing(root,pandem,"removed"),undefined);
  assert.ok(fit.wing.every(m=>m.visible));
});

// Private fixture readback only; never expose or add the models to CI artifacts.
// The ordinary hosted suite runs the ownership regression above.
test("exact private GR86 family retains the deck, matching Xeno mounting footprints",async t=>{
  const dir=process.env.GR86_WING_FIXTURES;
  if(!dir)return t.skip("Exact private fixture readback not mounted");
  const scenes={};
  for(const id of [...models,pandem]) {
    const bytes=await readFile(join(dir,id+".glb"));
    assert.equal(bytes.length,id===rz?17663012:id===wide?17628580:17706508);
    assert.equal(createHash("sha256").update(bytes).digest("hex"),gr86WingPins[id]);
    scenes[id]=(await loadVehicleGeometry(bytes)).scene;
  }
  const rayAt=(mesh,x,z)=>{
    const old=mesh.material.side;mesh.material.side=DoubleSide;
    const ray=new Raycaster(new Vector3(x,2,z),new Vector3(0,-1,0));
    const hits=ray.intersectObject(mesh,false);
    mesh.material.side=old;
    return hits[0]?.point.y;
  };
  const fits=models.map(id=>findGr86Wing(scenes[id],id));
  for(const root of Object.values(scenes))root.updateWorldMatrix(true,true);
  assert.ok(fits.every(Boolean));
  for(const x of [-.2,-.13,.13,.2])for(const z of [-1.77,-1.82,-1.87]){
    const a=rayAt(fits[0].deck,x,z),b=rayAt(fits[1].deck,x,z);
    assert.ok(Number.isFinite(a)&&Number.isFinite(b)&&Math.abs(a-b)<.0003);
  }
  verifyPandem(scenes[pandem]);
  // Exercise real authored material identities in both orders. Only the
  // deck/body paint should get a finish lease; donor carbon, badge and trim
  // retain their own authored maps, normals and material coefficients.
  const look = {color: "#236ca5", finish: "Metallic"};
  for(const id of models) for(const paintFirst of [true,false]){
    const root=scenes[id], other=otherGr86Wing(id), donor=scenes[other];
    const base=findGr86Wing(root,id), spare=findGr86Wing(donor,other);
    const deck=base.deck.material;
    const source=spare.wing.map(mesh=>({mesh,material:mesh.material,
      color:mesh.material.color.getHex(), metalness:mesh.material.metalness, roughness:mesh.material.roughness,
      map:mesh.material.map,normalMap:mesh.material.normalMap,uv:mesh.geometry.attributes.uv,normal:mesh.geometry.attributes.normal}));
    let restorePaint=paintFirst ? applyTrialPaint(root,id,look) : undefined;
    const restoreWing=mountGr86Wing(root,id,other,donor);
    assert.ok(restoreWing);
    if(!paintFirst)restorePaint=applyTrialPaint(root,id,look);
    assert.notEqual(base.deck.material,deck);
    assert.equal(base.deck.material.color.getHexString(),"236ca5");
    const fitted=root.getObjectByName("gr86-shared-wing");
    assert.equal(fitted.children.length,source.length);
    for(let i=0;i<source.length;i++){
      const {mesh,material,color,metalness,roughness,map,normalMap,uv,normal}=source[i];
      const part=fitted.children[i];
      assert.equal(part.material,material,"body finish must not recolor donor trim");
      assert.equal(part.geometry,mesh.geometry);
      assert.equal(part.geometry.attributes.uv,uv);
      assert.equal(part.geometry.attributes.normal,normal);
      assert.equal(part.material.map,map);
      assert.equal(part.material.normalMap,normalMap);
      assert.equal(part.material.color.getHex(),color);
      assert.equal(part.material.metalness,metalness);
      assert.equal(part.material.roughness,roughness);
    }
    // Mirror the cleanup order for the two operations.
    if(paintFirst){restoreWing();restorePaint();}
    else{restorePaint();restoreWing();}
    assert.equal(base.deck.material,deck);
    assert.ok(base.wing.every(mesh=>mesh.visible));
    assert.ok(source.every(x=>x.mesh.material===x.material));
  }
  for(const paintFirst of [true,false]){
    const root=scenes[pandem], fit=findGr86Wing(root,pandem), raw=fit.deck.geometry, material=fit.deck.material;
    let restorePaint=paintFirst ? applyTrialPaint(root,pandem,look) : undefined;
    const remove=mountGr86Wing(root,pandem,"removed");
    assert.ok(remove);
    if(!paintFirst)restorePaint=applyTrialPaint(root,pandem,look);
    assert.equal(fit.deck.geometry.index.count,11556);
    assert.equal(fit.deck.material.color.getHexString(),"236ca5");
    if(paintFirst){remove();restorePaint();}
    else{restorePaint();remove();}
    assert.equal(fit.deck.geometry,raw);
    assert.equal(fit.deck.material,material);
    assert.ok(fit.wing.every(mesh=>mesh.visible));
  }
  // Xeno interiors are geometrically identical, not two distinct seat donors.
  const interiors = models.map(id=>{ const meshes=[]; scenes[id].traverse(m=>{if(m.isMesh && /Interior_Geo/.test(m.name+" "+m.parent?.name)) meshes.push(m);}); return meshes; });
  assert.equal(interiors[0].length,3);
  for(let i=0;i<3;i++){
    const a=interiors[0][i].geometry,b=interiors[1][i].geometry;
    assert.deepEqual(a.index.array,b.index.array);
    for(let j=0;j<a.attributes.position.count;j++)for(const axis of ["getX","getY","getZ"])
      assert.equal(a.attributes.position[axis](j),b.attributes.position[axis](j));
  }
  for(const id of models){
    verifySwap(scenes[id],scenes[otherGr86Wing(id)],id);
    const source=findGr86Wing(scenes[id],id);
    assert.ok(source.deck.visible);
    const wingBounds=new Box3();
    source.wing.forEach(m=>wingBounds.union(new Box3().setFromObject(m,true)));
    assert.ok(wingBounds.min.z < -1.65 && wingBounds.max.z < -1.65);
  }
});
