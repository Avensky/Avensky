import assert from "node:assert/strict";
import test from "node:test";
import { BufferGeometry, Float32BufferAttribute } from "three";
import { bayStreetFurniture } from "../src/world/bayStreetFurniture.ts";
import { baySurroundings } from "../src/world/baySurroundings.ts";
import { buildBaySector } from "../src/worldBuilder/roads/baySector.ts";
import { decodeSector, usesCoastalFrame } from "../src/world/regionalSurface.ts";
import { bayColors } from "../src/world/bayColors.ts";
import { measurePavement } from "../src/game/qa/measureBayCuts.ts";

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
    assert.ok(has(layers,5) && has(layers,18) && has(layers,21) && has(layers,13));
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
  assert.ok(has(dress(a,b),13));
  assert.ok(!has(dress(a),13));
  assert.ok(!has(dress(a,b,strip(2,6545,10485,4,140,9)),13));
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
  assert.ok(has(scene(7,6.6),13));
  assert.ok(!has(scene(12,6.6),13));
  assert.ok(!has(scene(7,2),13));
});
