import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dealerDistrict } from "../src/worldBuilder/generation/dealerDistrict.ts";
import { accessId, dealerId, dealerLocations, retailDirectory } from "../src/worldBuilder/generation/dealerLocations.ts";
import { dealerPaint } from "../src/worldBuilder/generation/dealerSurface.ts";
import { authoredSurfaceHeight } from "../src/worldBuilder/generation/authoredSurfaceHeight.ts";
import { trialPose, lap } from "../src/worldBuilder/generation/dealerTrial.ts";
import { layoutShapeCount, MAX_LAYOUT_PARTS, parseLayout } from "../src/worldBuilder/document/layoutDocument.ts";
import { SOUTH_BAY_PRIVATE_MALL_SHAPES } from "../src/worldBuilder/generation/southBayDestinations.ts";

const layout = JSON.parse(readFileSync(new URL("../../avenlab-server/src/assets/blocks/binational_practice_colliders.json", import.meta.url),"utf8")).authored_layout;
const placed=layout.objects.filter(o=>o.id.startsWith("auto-row-"));
const base=layout.objects.filter(o=>!o.id.startsWith("auto-row-"));
const land=base.filter(o=>o.id.startsWith("binational-land-"));
const ramp=placed.find(o=>o.id===accessId);

test("dealer row is installed once on the actual regional map with its native shape budget intact",()=>{
  parseLayout(layout,"binational_practice");
  assert.deepEqual(dealerDistrict(base),placed);
  assert.throws(()=>dealerDistrict(layout.objects),/already installed/);
  assert.equal(layoutShapeCount(placed),9);
  assert.ok(layoutShapeCount(layout.objects)+SOUTH_BAY_PRIVATE_MALL_SHAPES<=MAX_LAYOUT_PARTS);
  assert.equal(placed.filter(o=>o.piece==="repair-shop").length,8);
  assert.equal(placed.filter(o=>o.vehicle).length,28);
  assert.equal(dealerLocations.filter(s=>s.bikes).length,2);
  assert.deepEqual(dealerLocations.filter(s=>s.x===590).map(s=>s.z),[212,280,348,416,484]);
  for (const site of dealerLocations) {
    const pad=placed.find(o=>o.id===dealerId(site));
    const body=pad.parts[0];
    assert.ok(pad.solid && (body.position[2]+body.size[2]/2)<-.325);
    const cars=placed.filter(o=>o.id.startsWith(pad.id+"-stock-"));
    assert.deepEqual(cars.map(o=>o.vehicle.asset),site.stock);
    for (const car of cars) {
      const [x,y,z]=car.position;
      const a=site.yaw*Math.PI/180, u=(x-site.x)*Math.cos(a)-(z-site.z)*Math.sin(a);
      assert.ok(!car.solid && car.parts.length===0);
      assert.ok(Math.abs(u)-Math.hypot(car.size[0],car.size[2])/2 > pad.size[0]*.3);
      assert.ok(Math.abs(y-authoredSurfaceHeight(land,x,z)-.04)<.0001);
    }
    const [x,y,z]=pad.position, road=authoredSurfaceHeight(land,x,z);
    assert.ok(road>y && road+2<y+pad.size[1]);
    assert.ok(dealerPaint(land,pad).size >= 3);
  }
});

test("the native Sweetwater apron meets the road across its full width and buries its low edge",()=>{
  const street=base.find(o=>o.id==="south-bay-street-22-0-36");
  const angle=ramp.yaw*Math.PI/180, c=Math.cos(angle), s=Math.sin(angle);
  assert.ok(ramp.solid && ramp.parts[0].rise*ramp.size[1]/ramp.size[0]<.05);
  for(let cross=-5;cross<=5;cross+=.5) {
    const end=(t)=>[ramp.position[0]+t*c+cross*s,ramp.position[2]-t*s+cross*c];
    const [x,z]=end(56), [bx,bz]=end(-56);
    const top=ramp.position[1]+4, halfRise=ramp.parts[0].rise*4;
    assert.ok(Math.abs(authoredSurfaceHeight([street],x,z)-(top+halfRise))<.055);
    assert.ok(authoredSurfaceHeight(land,bx,bz)>top-halfRise);
  }
  assert.ok(dealerPaint(land,ramp).size>=3);
  const scrambled=base.map(o=>o===street?{...o,position:[o.position[0],o.position[1]+.5,o.position[2]]}:o);
  assert.throws(()=>dealerDistrict(scrambled),/Sweetwater/);
});

test("a west-facing dealership aligns its moving car and all trial markings",()=>{
  for (let n=0;n<=72;n++){
    const a=trialPose(lap*n/72), b=trialPose(lap*n/72,-90);
    assert.ok(Math.abs(b.x+a.z)<1e-6 && Math.abs(b.z-a.x)<1e-6);
    assert.ok(Math.abs(b.yaw-a.yaw+Math.PI/2)<1e-6);
  }
});

test("pins follow the actual room, including motorcycle displays and migrated saves",()=>{
  const installed=retailDirectory(layout.objects);
  assert.equal(installed.filter(p=>p.installed).length,8);
  assert.equal(installed.find(p=>p.category==="Motorcycles").name,"Harbor Motorcycles");
  assert.match(installed.find(p=>p.id==="convoy").name,/Mesa Cycles/);
  assert.ok(retailDirectory(base).every(p=>!p.installed));
  assert.equal(retailDirectory(base).find(p=>p.id==="cycle"),undefined);
  const pad=placed.find(o=>o.id==="auto-row-cycle");
  const changed=retailDirectory([{...pad,position:[700,5,341]}]);
  assert.equal(changed.find(p=>p.id==="cycle").x,700);
});
