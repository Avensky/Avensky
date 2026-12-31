import assert from "node:assert/strict";
import test from "node:test";
import { BufferGeometry, Float32BufferAttribute, Group, Matrix4, Mesh, Texture, Vector3 } from "three";
import { terrainPatch } from "../src/worldBuilder/document/terrainGrid.ts";
import { colliderBox } from "../src/worldBuilder/generation/excavation.ts";
import { landSurvey } from "../src/worldBuilder/generation/landSurvey.ts";
import { stagingSceneryFor } from "../src/worldBuilder/props/stagingScenery.ts";
import { restTreePrimitives } from "../src/worldBuilder/scene/geographicTreeLod.ts";
import { bindSouthBayGreen, southBayGreenOwners, southBayGreenSource, southBayNativeTree,
  southBaySurfaceKey, southBayTreeDefinition } from "../src/worldBuilder/generation/southBayGreen.ts";
import { createSouthBayUnderstorey } from "../src/world/southBayUnderstorey.ts";

const flat = (id, x0=-100, x1=100, z0=-100, z1=100, y=10, surface="grass") => terrainPatch(id, id,
  [[x0,y,z0],[x0,y,z1]].map((p,i) => [p,[x1,y,i ? z1 : z0]]), "#638548", "terrain-grid", surface);
function source() {
  return { ...southBayGreenSource, bounds: [-100,-100,100,100],
    models: [{ ...southBayGreenSource.models[0], sourceMinY: 0, rootFloorMinY: 0,
      rawSize: [30,40,32], leafBottom: .25, radius: .4, branchProfile: [[.1,.025],[.2,.03],[1,.05]] }],
    trees: [
      [0,-12,10,0,40,0,"#b0ca96",1,2],
      [0,45,10,0,12,.6,"#bdd5a8",0,1],
      [0,-5,10,0,40,0,"#bdd5a8",0,1],
      [0,65,10,0,12,.3,"#bdd5a8",0,1],
    ],
    shrubs: [[0,-35,10,25,2,2,0,"#a1c58d"],[1,1,10,20,2,2,.2,"#95bb81"],
      [1,36,10,26,2,2,.7,"#95bb81"],[0,60,10,20,2,2,0,"#a1c58d"]],
  };
}
const indices = owners => owners.flatMap(owner => owner.sourceTreeIndices).sort((a,b)=>a-b);
const allShrubs = owners => owners.flatMap(owner=>owner.shrubs);

test("reviewed source frames preserve asymmetric root pivots, uniform scale, and the existing registered tree URLs", () => {
  for (const [index, frame] of southBayGreenSource.models.entries()) {
    const catalog = stagingSceneryFor(frame.piece), before=structuredClone(catalog), definition = southBayTreeDefinition(index);
    assert.deepEqual(definition.urls, catalog.urls);
    assert.deepEqual(catalog,before,"the shared catalog is not edited");
    assert.deepEqual(definition.origin, [0,frame.rootFloorMinY,0]);
    assert.ok(frame.rootFloorMinY >= frame.sourceMinY);
    const vertex = [frame.rawSize[0]*.23,frame.sourceMinY+frame.rawSize[1]*.61,-frame.rawSize[2]*.31];
    const geometry = new BufferGeometry().setAttribute("position", new Float32BufferAttribute([
      ...vertex, vertex[0]+1,vertex[1],vertex[2], vertex[0],vertex[1]+1,vertex[2]],3));
    geometry.setIndex([0,1,2]);
    const scene = new Group(); scene.add(new Mesh(geometry));
    const primitive = restTreePrimitives(scene, definition)[0];
    const row = [index,1100,12,1410,38,.7,"#bdd5a8",1,2], item = southBayNativeTree(row,20,[1100,12,1410]);
    const transform = new Matrix4().makeRotationY(.7).scale(new Vector3(...item.size));
    transform.setPosition(...item.position);
    const actual = new Vector3().fromBufferAttribute(primitive.geometry.attributes.position,0).applyMatrix4(transform);
    const expected = new Vector3(vertex[0],vertex[1]-frame.rootFloorMinY,vertex[2])
      .multiplyScalar(38/frame.rawSize[1]).applyAxisAngle(new Vector3(0,1,0),.7).add(new Vector3(...item.position));
    assert.ok(actual.distanceTo(expected)<5e-6, frame.piece);
    assert.ok((frame.rootFloorMinY-frame.sourceMinY)*38/frame.rawSize[1]<.15, "alternate LOD root floors embed by centimetres");
    primitive.geometry.dispose();geometry.dispose();
  }
});

test("native bindings follow exact resident owner geometry and cannot fall back from an absent bank to a lower tile", () => {
  const data = source(), field = flat("binational-land-test",-100,100,-100,100,9.5), bank=flat("south-bay-bank-test",-15,-9,-8,8);
  const objects = [field,bank], before = structuredClone(objects), allowed = new Set(objects.map(item=>item.id));
  const binding = bindSouthBayGreen(objects,allowed,data);
  const options = {source:data,bindings:binding}, full=southBayGreenOwners(objects,options);
  assert.deepEqual(objects,before);
  assert.deepEqual(southBayGreenOwners([...objects].reverse(),options),full);
  assert.deepEqual(southBayGreenOwners([...objects,structuredClone(bank)],options),full);
  assert.equal(full.find(owner=>owner.ownerId===bank.id).trees[0].position[1],10);
  assert.ok(!indices(southBayGreenOwners([field],options)).includes(0));
  assert.ok(!indices(southBayGreenOwners(objects,{...options,exclude:bank.id})).includes(0));
  const moved=structuredClone(bank);moved.position[1]+=.1;
  assert.notEqual(southBaySurfaceKey(bank),southBaySurfaceKey(moved));
  assert.ok(!indices(southBayGreenOwners([field,moved],options)).includes(0));
  assert.ok(!indices(southBayGreenOwners([...objects,moved],options)).includes(0),"conflicting duplicate owner IDs fail closed");
  assert.deepEqual(southBayGreenOwners(objects,{...options,bindings:{...binding,sourceVegetationSha256:"stale"}}),[]);
  const changed=structuredClone(data);changed.trees[0][1]-=2;
  assert.deepEqual(southBayGreenOwners(objects,{...options,source:changed}),[],"a changed reviewed planting requires a source rebind");
  assert.deepEqual(bindSouthBayGreen(objects,new Set(),data).trees,[]);
  assert.deepEqual(southBayGreenOwners([],options),[]);
});

test("pavement gates use full crown, low branches, wind headroom and the entire understorey envelope", () => {
  const data=source(), field=flat("south-bay-land-test"), road=flat("south-bay-road-test",-3.65,3.65,-70,70,10,"firm");
  road.terrain.traffic="two-way";
  const binding=bindSouthBayGreen([field],new Set([field.id]),data), options={source:data,bindings:binding};
  const owners=southBayGreenOwners([field,road],options);
  assert.deepEqual(indices(owners),[0,1,3],"only the approved high canopy crosses local pavement");
  assert.equal(allShrubs(owners).length,3);
  for(const shrub of allShrubs(owners)) {
    assert.ok(Math.hypot(shrub.size[0]/2,shrub.size[2]/2)<=shrub.radius+1e-9);
    assert.equal(landSurvey([road]).footprint(shrub.position[0],shrub.position[2],shrub.radius*2+1,shrub.radius*2+1,0),undefined);
  }
  const low=structuredClone(data);low.models[0].leafBottom=.16;
  assert.ok(!indices(southBayGreenOwners([field,road],{source:low,bindings:bindSouthBayGreen([field],new Set([field.id]),low)})).includes(0));
  const leaning=structuredClone(data);leaning.models[0].branchProfile=[[1,.35]];
  assert.ok(!indices(southBayGreenOwners([field,road],{source:leaning,bindings:bindSouthBayGreen([field],new Set([field.id]),leaning)})).includes(0));
  const coarse=southBayGreenOwners([field,road],{...options,lowDetail:true});
  assert.ok(indices(coarse).includes(0),"lower detail retains the approved canopy run");
  assert.ok(indices(coarse).length<indices(owners).length);
  assert.ok(allShrubs(coarse).length<allShrubs(owners).length);
});

test("missing or unsuitable ground suppresses a root instead of inventing a floating surface", () => {
  const data=source(), field=flat("south-bay-land-test");
  for(const wrong of [flat(field.id,-100,100,-100,100,10,"firm"),
    {...field,solid:false}]) assert.equal(bindSouthBayGreen([wrong],new Set([field.id]),data).trees.length,0);
  const lowered=flat(field.id,-100,100,-100,100,8),grounded=bindSouthBayGreen([lowered],new Set([field.id]),data);
  const retained=southBayGreenOwners([lowered],{source:data,bindings:grounded});
  assert.ok(!indices(retained).includes(0),"reviewed canopy roots retain the 1 m adaptation bound");
  assert.ok(retained.flatMap(owner=>owner.trees).every(tree=>tree.position[1]===8),"background trees use actual native ground");
  const binding=bindSouthBayGreen([field],new Set([field.id]),data);
  const outside=structuredClone(data);outside.bounds=[0,0,10,10];
  assert.deepEqual(southBayGreenOwners([field],{source:outside,bindings:binding}),[]);
});

test("reviewed destination gaps, existing native structures and water retain their clear envelopes",()=>{
  const data=source(),field=flat("south-bay-land-test"),binding=bindSouthBayGreen([field],new Set([field.id]),data);
  const building=colliderBox("existing-native-shop","building",[45,10,0],[8,9,8],"#888888",21);
  const options={source:data,bindings:binding};
  assert.ok(!indices(southBayGreenOwners([field,building],options)).includes(1));
  const flood=colliderBox("binational-water-test","coastal-water-visual",[0,10,-15],[200,2,200],"#386788",0,false);
  assert.deepEqual(southBayGreenOwners([field,flood],options),[]);
  const lowWater={...flood,position:[0,0,-15]};
  assert.deepEqual(southBayGreenOwners([field,lowWater],options),southBayGreenOwners([field],options));
  const reserved={...data,destinationReservations:[{id:"native-plot",bounds:[40,-3,49,3],margin:3}],
    visibilityExclusions:[{id:"clear-view",position:[65,10,0],radius:6,kind:"scenic-gap"}]};
  const next=indices(southBayGreenOwners([field],{source:reserved,bindings:bindSouthBayGreen([field],new Set([field.id]),reserved)}));
  assert.ok(!next.includes(1)&&!next.includes(3));
});

test("native understorey keeps cutout foliage, matched depth motion, measured costs, and loader-owned textures", () => {
  const texture=new Texture();let textureDisposals=0;texture.addEventListener("dispose",()=>textureDisposals++);
  const resource=createSouthBayUnderstorey(texture);let disposed=0;
  for(const item of [...Object.values(resource.geometries),resource.material,resource.depth])item.addEventListener("dispose",()=>disposed++);
  for(const [species,geometry] of Object.entries(resource.geometries)) {
    geometry.computeBoundingBox();const box=geometry.boundingBox;
    assert.ok(Math.abs(box.min.y)<1e-6 && Math.abs(box.max.y-1)<1e-6);
    assert.ok(box.min.x>=-.500001 && box.max.x<=.500001 && box.min.z>=-.500001 && box.max.z<=.500001);
    assert.equal(resource.triangles[species],geometry.index.count/3);
    assert.ok(resource.triangles[species]<1200);
    assert.equal(geometry.attributes.uv.count,geometry.attributes.position.count);
  }
  assert.equal(resource.material.map,texture);assert.equal(resource.depth.map,texture);
  assert.equal(resource.material.alphaTest,.3);assert.equal(resource.depth.alphaTest,.3);
  assert.equal(resource.material.transparent,false);
  const shader=()=>({uniforms:{},vertexShader:"#include <common>\n#include <begin_vertex>",fragmentShader:"#include <common>\n#include <color_fragment>"});
  const visible=shader(),depth=shader();resource.material.onBeforeCompile(visible,null);resource.depth.onBeforeCompile(depth,null);
  assert.equal(visible.vertexShader,depth.vertexShader);
  resource.updateTime(12.5);
  assert.equal(visible.uniforms.canopyTime.value,12.5);assert.equal(depth.uniforms.canopyTime.value,12.5);
  resource.updateTime(0);assert.equal(visible.uniforms.canopyTime.value,0);assert.equal(depth.uniforms.canopyTime.value,0);
  resource.dispose();assert.equal(disposed,4);assert.equal(textureDisposals,0);
});
