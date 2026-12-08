import test from "node:test";
import assert from "node:assert/strict";
import {emptyLayout, parseLayout, partTransform} from "../src/worldBuilder/document/layoutDocument.ts";
import {colliderBox} from "../src/worldBuilder/generation/excavation.ts";
import {terrainPatch} from "../src/worldBuilder/document/terrainGrid.ts";
import {previewPierMooring} from "../src/worldBuilder/generation/pierMooring.ts";
import {isMooredMarinaBoat} from "../src/worldBuilder/props/sceneryDetail.ts";

const cargo = "stage-container-ship", fisher = "stage-fishing-boat-glb";
function site() {
  const box = (id,piece,x,y,z,w,h,d,solid=true) =>
    colliderBox(id,piece,[x,y,z],[w,h,d],"#99aa88",0,solid);
  const pier = box("pier-a","pier",0,.5,0,185,1.5,10);
  const north = box("north","excavated-water",0,-.04,-45,500,.04,90,false);
  const south = box("south","excavated-water",0,-.04,45,500,.04,90,false);
  const bed = terrainPatch("bed","Harbor bed",[[[-250,-10,-90],[250,-10,-90]],[[-250,-10,90],[250,-10,90]]],"#958978","terrain-grid","sand");
  const base = parseLayout({...emptyLayout("port-test"),ground:false,repeat:false,objects:[pier,north,south,bed],
    groups:[{id:"quays",kind:"district",parentId:null,name:"Quays",objectIds:[pier.id]}]});
  return {base,pier,box};
}

test("existing quay fits the native long-axis ship on two faces and preserves authored state and group membership", () => {
  const {base,pier} = site(), text=JSON.stringify(base);
  const first=previewPierMooring(base,pier.id,cargo), second=previewPierMooring(first.doc,pier.id,cargo);
  const a=first.addedPieces[0], b=second.addedPieces[0];
  assert.equal(JSON.stringify(base),text);
  assert.equal(a.position[1],-5.04);
  assert.deepEqual(a.size,[160,29.627,22.557]);
  assert.ok(Math.sign(a.position[2])===-Math.sign(b.position[2]));
  assert.ok(Math.abs(a.position[2])-a.size[2]/2 > 5);
  assert.notEqual(a.id,b.id);
  assert.ok(isMooredMarinaBoat({...a,id:"land-27-"+a.id}));
  assert.ok(isMooredMarinaBoat({...a,id:"land-1-scene-cargo-berth-12-1"}));
  assert.equal(isMooredMarinaBoat({id:"scene-cargo-berth-12-2",piece:"stage-prop-133"}),false);
  assert.deepEqual(second.doc.groups[0].objectIds,[pier.id,a.id,b.id]);
  assert.throws(()=>previewPierMooring(second.doc,pier.id,cargo),/obstructed/);
});

test("rotating the entire quay carries the native model axis, waterline and departure corridor with it", () => {
  const {base,pier} = site();
  const original=previewPierMooring(base,pier.id,cargo).addedPieces[0], radians=37*Math.PI/180;
  // Move and rotate the full map, including both water rectangles.
  const rotated={...base,objects:base.objects.map(o=>({...o,yaw:o.yaw+37,position:[
    200+o.position[0]*Math.cos(radians)+o.position[2]*Math.sin(radians),o.position[1]+3,
    70-o.position[0]*Math.sin(radians)+o.position[2]*Math.cos(radians)]}))};
  const boat=previewPierMooring(rotated,pier.id,cargo).addedPieces[0];
  assert.equal((boat.yaw-original.yaw+360)%360,37);
  assert.ok(Math.abs(boat.position[1]+2.04)<1e-8);
  assert.ok(Math.abs(boat.position[0]-(200+original.position[2]*Math.sin(radians)))<1e-7);
});

test("the departure rejects shallow shoals, dry seams, and low bridges; a high bridge clears the ship", () => {
  const {base,pier,box} = site();
  const withObjects = objects => ({...base,objects:[...base.objects,...objects]});
  const ridge=terrainPatch("shoal","Narrow shoal",[[[-250,-4.9,-70],[250,-4.9,-70]],[[-250,-4.9,70],[250,-4.9,70]]],"#665544","terrain-grid","sand");
  assert.throws(()=>previewPierMooring(withObjects([ridge]),pier.id,cargo),/shallow/);
  assert.throws(()=>previewPierMooring({...base,ground:true},pier.id,cargo,0),/shallow/);
  assert.throws(()=>previewPierMooring({...base,objects:base.objects.map(o=>o===base.objects[0]?{...o,position:[0,40,0]}:o)},pier.id,cargo),/deck beside/);
  // Both 10 cm gaps fall beyond the moored hull but across every departure.
  const split={...base,objects:[pier,base.objects[3],...[
    [-250,-99.05],[-98.95,98.95],[99.05,250]].map(([a,b],i)=>box("tile-"+i,"excavated-water",(a+b)/2,-.04,0,b-a,.04,180,false))]};
  assert.throws(()=>previewPierMooring(split,pier.id,cargo),/continuous water/);
  const bridges=y=>[-130,130].map((x,i)=>box("bridge-"+i,"bridge-deck",x,y,0,2,1,180));
  assert.throws(()=>previewPierMooring(withObjects(bridges(12)),pier.id,cargo),/obstructed/);
  assert.ok(previewPierMooring(withObjects(bridges(48)),pier.id,cargo));
});

test("the green fishing boat keeps clearance for gear across a beam three times its collision width", () => {
  const {base,pier} = site();
  const boat=previewPierMooring(base,pier.id,fisher).addedPieces[0];
  assert.equal(boat.size[0],15.7);
  const sidegap=Math.abs(boat.position[2])-5-boat.size[0]/2;
  assert.ok(sidegap>=.49);
  const hull=partTransform(boat,boat.parts[0]);
  assert.ok(hull.size[0]<boat.size[0]);
  assert.throws(()=>previewPierMooring({...base,objects:base.objects.map(o=>o.id===pier.id?{...o,size:[10,2,6]}:o)},pier.id,fisher),/at least/);
});

test("water coverage uses the same first authored surface as the live water query", () => {
  const {base,pier,box}=site();
  const lower=box("ocean","coastal-water-visual",0,-8.04,0,500,.04,180,false);
  const covering={...base,objects:[...base.objects,lower]};
  assert.equal(previewPierMooring(covering,pier.id,cargo).addedPieces[0].position[1],-5.04);
  const exposed={...base,objects:[pier,base.objects[3],box("center","excavated-water",0,-.04,0,170,.04,180,false),lower]};
  assert.throws(()=>previewPierMooring(exposed,pier.id,cargo),/continuous water/);
});

test("model colliders, modular quay obstructions and elevated road decks participate in the survey", async () => {
  const {readFile}=await import("node:fs/promises");
  const map=JSON.parse(await readFile(new URL("../../avenlab-server/src/assets/blocks/harbor_gate_colliders.json",import.meta.url),"utf8"));
  const fuel=map.authored_layout.objects.find(o=>o.id==="harbor-218");
  const kit=map.authored_layout.objects.find(o=>o.id==="harbor-211");
  const {base,pier}=site();
  const sides=item=>[...base.objects,...[-1,1].map((s,i)=>({...item,id:"obstacle-"+i,position:[0,0,s*17.294]}))];
  assert.equal(fuel.parts.length,0);
  assert.equal(kit.parts.length,0);
  for(const item of [fuel,kit]) assert.throws(()=>previewPierMooring({...base,objects:sides(item)},pier.id,cargo),/obstructed/);
  const deck=(y,piece)=>terrainPatch("viaduct","Viaduct",[[[-245,y,-70],[245,y,-70]],[[-245,y,70],[245,y,70]]],"#667788",piece,"firm");
  for (const piece of ["terrain-grid","tunnel-lining"]) {
    assert.throws(()=>previewPierMooring({...base,objects:[...base.objects,deck(11,piece)]},pier.id,cargo),/obstructed/);
    assert.ok(previewPierMooring({...base,objects:[...base.objects,deck(48,piece)]},pier.id,cargo));
  }
});
