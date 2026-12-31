import assert from "node:assert/strict";
import test from "node:test";
import { BoxGeometry, BufferGeometry, Float32BufferAttribute, Group, MeshStandardMaterial } from "three";
import { bayStreetFurniture } from "../src/world/bayStreetFurniture.ts";
import { baySurroundings } from "../src/world/baySurroundings.ts";
import { buildBaySector } from "../src/worldBuilder/roads/baySector.ts";
import { decodeSector, usesCoastalFrame } from "../src/world/regionalSurface.ts";
import { bayColors } from "../src/world/bayColors.ts";
import { measurePavement } from "../src/game/qa/measureBayCuts.ts";
import { plantPlacements } from "../src/world/palmPlacements.ts";
import { createPalmVegetation, gardenSpecies } from "../src/world/palmVegetation.ts";

function strip(layer,x,z,w,d,y) {
  const geometry=new BufferGeometry();
  geometry.setAttribute("position",new Float32BufferAttribute([
    x-w/2,y,z-d/2, x-w/2,y,z+d/2, x+w/2,y,z+d/2, x+w/2,y,z-d/2,
  ],3));
  geometry.setIndex([0,1,2,0,2,3]);
  return {layer,geometry};
}
const earth=strip(1,2220,9628,160,160,2);
const main=strip(2,2220,9628,19,145,2.05);
const furniture=(...layers)=>bayStreetFurniture(2220,9628,[layers],true);
const has=(out,n)=>out.some(l=>l.layer===n);

test("the published lane compiler feeds real street fixtures in both driving cameras",()=>{
  const {surface}=buildBaySector([{
    id:"strand",profile:"strand",source:"strand-profile-fixture",structure:"road",
    guide:[[2200,2.05,9568],[2220,2.05,9628],[2240,2.05,9688]],
  }],{positions:[2140,2,9548,2140,2,9708,2300,2,9708,2300,2,9548],indices:[0,1,2,0,2,3]});
  const sector=decodeSector(surface);
  const cut=measurePavement([sector],2220,9628,false);
  assert.ok(Math.abs(cut.w-19)<.005 && Math.abs(cut.y-2.05)<.01);
  for (const distant of [true,false]) {
    const layers=baySurroundings(2240,9600,[sector].values(),distant);
    assert.ok(has(layers,5) && has(layers,18) && has(layers,21));
    assert.ok(!has(layers,13) && !has(layers,12) && !has(layers,19));
    const palms=plantPlacements(layers);
    assert.ok(palms.length && palms.every(p=>p.kind==="palm" && p.radius===2.35 && Math.abs(p.y-2)<.01));
    for (const {geometry,layer} of layers) {
      assert.ok(layer>=5 && layer<=6+bayColors.length);
      const p=geometry.getAttribute("position");
      assert.ok(p.array.every(Number.isFinite));
      if (layer===18) for(let i=0;i<p.count;i++) {
        const offset=(p.getX(i)-2220-(p.getZ(i)-9628)/3)/Math.hypot(1,1/3);
        assert.ok(offset>11.09 && offset<14.11);
      }
      geometry.dispose();
    }
  }
  assert.equal(sector.length,2);
});

test("no invented riding surface across a native path, elevated crossing or open water",()=>{
  assert.deepEqual(furniture(main),[]);
  assert.deepEqual(furniture(earth,strip(2,2220,9628,19,145,13)),[]);
  assert.deepEqual(furniture(strip(1,2220,9628,160,160,-2),main),[]);
  assert.equal(has(furniture(earth,main,strip(2,2233,9628,3,160,2.1)),18),false);
  assert.equal(measurePavement([[earth]],2220,9628,false),undefined);
  const layers=furniture(earth,main,strip(2,2220,9628,120,10,9));
  const p=layers.find(l=>l.layer===18).geometry.getAttribute("position");
  for(let i=0;i<p.count;i++) assert.ok(Math.abs(p.getZ(i)-9628)>5);
});

test("median palms need real land between paired, parallel road edges",()=>{
  const dress=(...roads)=>bayStreetFurniture(6545,10485,[[strip(1,6545,10485,160,160,3),...roads]],true);
  const a=strip(2,6533,10485,17.9,140,3.05), b=strip(2,6557,10485,17.9,140,3.05);
  const palms=plantPlacements(dress(a,b));
  assert.ok(palms.length && palms.every(p=>Math.abs(p.x-6545)<.01 && Math.abs(p.y-3)<.001));
  const short=dress(strip(2,6533,10448,17.9,12,3.05),strip(2,6557,10448,17.9,12,3.05));
  assert.equal(plantPlacements(short).length,1);
  assert.ok(short.every(l=>l.geometry.getAttribute("position").count===0));
  assert.deepEqual(plantPlacements(dress(a)),[]);
  assert.deepEqual(plantPlacements(dress(a,b,strip(2,6545,10485,4,140,9))),[]);
});

test("both complete registered frame pairs qualify, never a mixture",()=>{
  const map_revision="60cf963c1bfc50b45c19c9d8dadf60392f7368ac81520fa9ee47d3c4ea159f87";
  const original={map_revision,
    manifest_sha256:"46e8f286c2ce06a270cd74ee6e7d72558b2b0fc2e02d8cf914942291614dddcf",
    collision_sha256:"3145e473aa2fcf345a56e43b58d827225af20f08755a5c9b47ed370e3157b121"};
  assert.ok(usesCoastalFrame(original));
  assert.ok(!usesCoastalFrame({...original,collision_sha256:"3120008244452b3ae9a5c2d899f2563d4e42435ff78ba9e3e4a63b926ee2e14c"}));
  assert.ok(!usesCoastalFrame({...original,map_revision:""}));
});

test("the installed 17.4 m Strand strip keeps the separate path at its reviewed offset",()=>{
  const ground=strip(1,1590,8000,160,160,1.9);
  const road=strip(2,1583.4,8000,17.4,145,1.94);
  const layers=bayStreetFurniture(1590,8000,[[ground,road]],true);
  const path=layers.find(l=>l.layer===18).geometry.getAttribute("position");
  for(let i=0;i<path.count;i++) {
    const offset=path.getX(i)-1583.4;
    assert.ok(offset>11.09 && offset<14.11);
  }
});

test("the installed I-5 halves can flank a sloped median but never a second level",()=>{
  const scene=(height,base)=>bayStreetFurniture(6684,10849,[
    [strip(1,6684,10849,160,160,base),strip(2,6666,10849,15.6,140,6.21)],
    [strip(2,6693.2,10849,15.6,140,height)],
  ],true);
  assert.ok(plantPlacements(scene(7,6.6)).length);
  assert.deepEqual(plantPlacements(scene(12,6.6)),[]);
  assert.deepEqual(plantPlacements(scene(7,2)),[]);
});

test("Coastal page changes install only current palm sites and leave the terrain, pavement and fixtures intact",t=>{
  const life=new AbortController(),root=new Group(),loads=[];
  const planting=createPalmVegetation(root,life.signal,(signal,install)=>loads.push({signal,install}));
  const first=baySurroundings(2220,9628,[[earth,main]],true);
  const second=baySurroundings(2220,9628,[[earth,strip(2,2220,9628,19,45,2.05)]],true);
  const source=[earth,main,...first,...second],before=source.map(({geometry:g})=>[g.index,g.getAttribute("position").version,g.drawRange.count]);
  const shape=new BoxGeometry(1,2,1),material=new MeshStandardMaterial(),model={parts:[{geometry:shape,material}]};
  t.after(()=>{life.abort();shape.dispose();material.dispose();for(const l of [...first,...second])l.geometry.dispose();});
  assert.ok(plantPlacements(first).length>plantPlacements(second).length && plantPlacements(second).length>0);
  const key="coastal-relief",ids=["datePalm","helios"];
  planting.replace(key,first);
  planting.replace(key,second);
  assert.equal(loads.length,1);
  assert.equal(root.children.length,0);
  for(const id of ids) loads[0].install(id,model);
  const verify=layers=>{
    planting.tick(2220,9628,100);
    for(const id of ids){
      const mesh=root.getObjectByName("palm-avenue-"+id);
      const seen=Array.from({length:mesh.count},(_,i)=>[mesh.instanceMatrix.array[16*i+12],mesh.instanceMatrix.array[16*i+14]]);
      const expected=plantPlacements(layers).filter(p=>gardenSpecies(p)===id).map(p=>[Math.fround(p.x),Math.fround(p.z)]);
      assert.deepEqual(seen.sort(),expected.sort());
    }
  };
  verify(second);
  planting.replace(key,first);
  verify(first);
  planting.replace(key,[]);
  assert.ok(loads[0].signal.aborted);
  assert.equal(root.children.length,0);
  planting.replace(key,second);
  loads[0].install("datePalm",model);
  assert.equal(root.children.length,0);
  for(const id of ids) loads[1].install(id,model);
  verify(second);
  life.abort();
  assert.equal(root.children.length,0);
  source.forEach(({geometry:g},i)=>{
    assert.equal(g.index,before[i][0]);
    assert.equal(g.getAttribute("position").version,before[i][1]);
    assert.equal(g.drawRange.count,before[i][2]);
  });
});
