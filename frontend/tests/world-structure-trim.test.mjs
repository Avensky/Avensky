import test from "node:test";
import assert from "node:assert/strict";
import { emptyLayout } from "../src/worldBuilder/document/layoutDocument.ts";
import { colliderBox } from "../src/worldBuilder/generation/excavation.ts";
import { harborLoop } from "../src/worldBuilder/generation/harborLoop.ts";
import { harborExchange } from "../src/worldBuilder/generation/harborExchange.ts";
import { summitSpine } from "../src/worldBuilder/generation/mountainPass.ts";
import { attachParking } from "../src/worldBuilder/generation/parkingPlacement.ts";
import { regionalDrive } from "../src/worldBuilder/generation/regionalDrive.ts";
import { districtDetail } from "../src/worldBuilder/generation/regionDetail.ts";
import { bridgeDeck, fittedPier, glazedShell, structureParts } from "../src/worldBuilder/scene/structureTrim.ts";
import { streetFinish } from "../src/worldBuilder/scene/streetSurface.ts";
import { transitSlots } from "../src/worldBuilder/scene/transitFit.ts";

const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-8,a+" differs from "+b);
function trim(o) {
  const original=structuredClone(o);
  const parts=structureParts(o,o.parts);
  assert.deepEqual(o,original);
  o.parts.forEach((p,i)=>assert.equal(parts[i],p));
  const added=parts.slice(o.parts.length);
  assert.ok(added.length,o.id);
  for(const p of added) {
    assert.equal(p.solid,false);
    assert.ok(p.position.every(Number.isFinite) && p.size.every(n=>Number.isFinite(n) && n>0));
  }
  return added;
}

test("legacy piers can use normalized private art or batched trim at the measured support",()=>{
  const worlds=[harborLoop().objects,harborExchange().objects,summitSpine(false).route];
  for(const objects of worlds){
    const piers=objects.filter(fittedPier);
    assert.ok(piers.length>=4);
    const slots=transitSlots(objects).filter(s=>s.family==="Bridge" && s.node==="Pier");
    assert.equal(slots.length,piers.length);
    for(const {item,at,size,yaw} of slots){
      const [x,y,z]=item.position;
      assert.deepEqual(at,[x,y+item.size[1]/2,z]);
      assert.deepEqual(size,item.size);
      assert.equal(yaw,item.yaw);
      trim(item);
    }
    const edited=structuredClone(piers[0]);
    edited.parts[0].position[0]=.14;
    assert.equal(transitSlots([edited]).length,0);
  }
});

test("slab trim follows graded miters, ends below the road, and never replaces a rail",()=>{
  const {objects}=harborLoop();
  const spans=objects.filter(bridgeDeck);
  assert.ok(spans.length>=40 && spans.some(o=>o.parts[0].rise<0));
  for(const o of spans){
    const slab=o.parts[0];
    assert.equal(streetFinish(o),"asphalt");
    const axis=slab.rise?0:2;
    for(const part of trim(o)){
      near(part.rise??0,slab.rise??0);
      near(part.size[axis],slab.size[axis]);
      near(part.position[axis],slab.position[axis]);
      assert.ok(part.position[1]+part.size[1]/2<slab.position[1]+slab.size[1]/2);
    }
  }
  const rails=objects.filter(o=>/rail|parapet/.test(o.piece));
  assert.ok(rails.length);
  for(const o of rails)assert.equal(structureParts(o,o.parts),o.parts);
  const deck={...spans[0],id:"route-1-0-floor",name:"Viaduct · 1"};
  assert.ok(bridgeDeck(deck));
  const beam={...deck,piece:"bridge-girder",parts:[-.3,.3].map(z=>({
    ...deck.parts[0],size:[.9,.6,.08],position:[0,-.3,z]
  }))};
  const flanges=trim(beam);
  assert.deepEqual([flanges.filter(p=>p.position[2]<0).length,flanges.filter(p=>p.position[2]>0).length],[4,4]);
});

test("a scoped garage fits the private bays, keeps the top open and leaves parking returns alone",()=>{
  const road=colliderBox("street","road",[0,-.3,0],[10,.3,100],"#445566",30);
  const {doc}=attachParking({...emptyLayout("test"),objects:[road],repeat:false},{above:2,below:0},0,1);
  const slots=transitSlots(doc.objects);
  assert.deepEqual(["Aisle","Bays","Ducts","Ceiling"].map(node=>slots.filter(s=>s.node===node).length),[2,4,1,1]);
  assert.ok(slots.every(s=>s.item.id.startsWith("plaza-1-")));
  assert.ok(!slots.some(s=>s.node==="Ceiling" && s.item.id.includes("park-p2")));
  assert.ok(!slots.some(s=>/rail|parking-bay|stripe/.test(s.item.piece)));
  for(const o of doc.objects){
    if((o.piece==="garage-column" && o.size[1]>=.9) || o.piece==="garage-apron")trim(o);
    if(o.piece==="garage-apron" || o.id.endsWith("-aisle"))assert.equal(streetFinish(o),"asphalt");
    if(o.piece==="parking-bay" || o.piece==="garage-parapet")assert.equal(structureParts(o,o.parts),o.parts);
  }
});

test("regional facades skip nested detail and tunnel strips follow the underside on a descent",()=>{
  const {objects}=regionalDrive();
  for(const kind of ["city-tower","city-building","office"])assert.ok(objects.some(o=>o.piece===kind && glazedShell(o)));
  assert.ok(!districtDetail("city",objects).some(glazedShell));
  const sky=objects.filter(o=>o.id.startsWith("skyway-road-"));
  assert.ok(sky.length>0 && sky.every(bridgeDeck));
  const regionalGarages=objects.filter(o=>/^(ridge|air)-garage-/.test(o.id));
  const ducts=items=>transitSlots(items).filter(s=>s.node==="Ducts").map(s=>s.item.id).sort();
  assert.deepEqual(ducts(regionalGarages),["air-garage-0-aisle","ridge-garage-0-aisle"]);
  assert.deepEqual(ducts(regionalGarages.filter(o=>o.id!=="air-garage-1-aisle")),["ridge-garage-0-aisle"]);
  const cover=objects.find(o=>o.id==="metro-cover");
  assert.equal(structureParts(cover,cover.parts,true),cover.parts);
  trim(cover);
  const roof=colliderBox("descending","excavated-tunnel-roof",[14,6,3],[30,.7,12],"#667777",51);
  const p=roof.parts[0];
  p.rise=-2.5;
  p.size[0]=.93;
  p.position[0]=.027;
  for(const rib of trim(roof)){
    near(rib.rise,p.rise*rib.size[0]/p.size[0]);
    const ceiling=p.position[1]-p.size[1]/2+p.rise*(rib.position[0]-p.position[0])/p.size[0];
    assert.ok(rib.position[1]<ceiling);
  }
});
