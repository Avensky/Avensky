import assert from "node:assert/strict";
import test from "node:test";
import {readFileSync} from "node:fs";
import RAPIER from "@dimforge/rapier3d-compat";
import {makeWorld} from "./fixtures/threeCityCollisionWorld.mjs";
import {partTransform} from "../src/worldBuilder/document/layoutDocument.ts";
import {region} from "../src/worldBuilder/generation/binationalGeo.ts";
import {regionalWaterfrontViews} from "../src/worldBuilder/generation/regionalMarinaDistrict.ts";
import {sanDiegoWaterfront} from "../src/worldBuilder/generation/sanDiegoWaterfront.ts";
import {landSurvey} from "../src/worldBuilder/generation/landSurvey.ts";
import {waterSurfaceAt} from "../src/worldBuilder/generation/waterRegions.ts";
import {stagingSceneryFor} from "../src/worldBuilder/props/stagingScenery.ts";
import craftProfiles from "../../avenlab-server/src/assets/staging-air-water-controls.json" with {type:"json"};

const map=JSON.parse(readFileSync(new URL("../../avenlab-server/src/assets/blocks/binational_practice_colliders.json",import.meta.url)));
const items=map.authored_layout.objects,byId=id=>items.find(o=>o.id===id);
const basins=[
  ["sd-yacht-club","sdyc",24,[[0,6],[0,84],[35,113],[63,130]]],
  ["marriott-marquis-marina","marriott",-56,[[0,6],[0,57],[-35,84],[-95,120]]],
];
const bed=landSurvey(items.filter(o=>o.id.startsWith("binational-land")));
const water=items.filter(o=>o.piece==="coastal-water-visual");
const proche=(a,b)=>assert.ok(Math.abs(a-b)<.006,`${a} != ${b}`);
function pose(id,yaw) {
  const site=sanDiegoWaterfront.find(s=>s.id===id),{x,z}=region.project(site.lon,site.lat);
  const a=yaw*Math.PI/180;
  return (u,v)=>[x+u*Math.cos(a)+v*Math.sin(a),z-u*Math.sin(a)+v*Math.cos(a)];
}

test("floating pontoons and finger decks meet the shore walk and clear the installed regional bed",()=>{
  for(const [id,short,yaw] of basins) {
    const place=pose(id,yaw),prefix="bin-marina-"+short+"-";
    assert.ok(regionalWaterfrontViews[id]);
    const quay=byId(prefix+"quay"),landing=place(0,1);
    const top=o=>o.position[1]+o.size[1];
    const site=items.filter(o=>o.id.startsWith(prefix));
    proche(top(quay),.75);
    assert.equal(site.filter(o=>o.id.includes("-finger-")).length,12);
    for(const dock of site.filter(o=>o.piece==="pier" || o===quay)) {
      const bb=bed.footprint(dock.position[0],dock.position[2],dock.size[0],dock.size[2],dock.yaw);
      assert.ok(bb.high <= top(dock)-.01, dock.id+" buried at "+bb.high);
      proche(top(dock),top(quay));
    }
    for(let j=0;j<2;j++) {
      const walk=byId(prefix+"walk-"+j),angle=yaw*Math.PI/180;
      const entry=[walk.position[0]-Math.sin(angle)*walk.size[2]/2,walk.position[2]-Math.cos(angle)*walk.size[2]/2];
      proche(Math.hypot(entry[0]-landing[0],entry[1]-landing[1]),14);
      for(const finger of site.filter(o=>o.id.includes("-finger-"+j+"-"))){
        const across=(finger.position[0]-walk.position[0])*Math.cos(angle)-(finger.position[2]-walk.position[2])*Math.sin(angle);
        assert.ok(Math.abs(across)<walk.size[0]/2+finger.size[0]/2 && Math.abs(across)>4);
      }
    }
    const boats=items.filter(o=>o.id.startsWith("marina-moored-"+short+"-"));
    assert.equal(boats.length,4);
    assert.ok(boats.every(o=>o.solid && stagingSceneryFor(o.piece)?.kind==="boat"));
    const sails=boats.filter(o=>o.piece==="stage-iolla");
    assert.ok(sails.length>=1 && sails.every(o=>o.size[1]>6 && o.parts.some(p=>p.position[1]>.5)));
    assert.equal(site.filter(o=>o.piece==="coastal-feather-palm").length,4);
  }
});

test("both banks berth hulls bow-in alongside the fingers with clearance from the main walk",()=>{
  for(const [,short] of basins) {
    const boats=items.filter(o=>o.id.startsWith("marina-moored-"+short+"-"));
    const banks=new Set();
    for(const boat of boats) {
      const [walkIndex,fingerIndex,side]=boat.id.split("-").slice(-3);
      const walk=byId(`bin-marina-${short}-walk-${walkIndex}`);
      const finger=byId(`bin-marina-${short}-finger-${walkIndex}-${fingerIndex}-${side}`);
      const yaw=walk.yaw*Math.PI/180, c=Math.cos(yaw), s=Math.sin(yaw);
      const across=(boat.position[0]-walk.position[0])*c-(boat.position[2]-walk.position[2])*s;
      const along=(boat.position[0]-finger.position[0])*s+(boat.position[2]-finger.position[2])*c;
      const profile=craftProfiles.find(p=>p.id===boat.piece);
      const heading=(boat.yaw-profile.modelYaw)*Math.PI/180;
      const towardWalk=-Math.sign(across)*(Math.sin(heading)*c-Math.cos(heading)*s);
      assert.ok(towardWalk>.999,boat.id+" bow points away from its slip head");
      const length=Math.max(boat.size[0],boat.size[2]), beam=Math.min(boat.size[0],boat.size[2]);
      const headGap=Math.abs(across)-walk.size[0]/2-length/2;
      const sideGap=Math.abs(along)-finger.size[2]/2-beam/2;
      assert.ok(headGap>.3 && headGap<.7,boat.id+" gap to main walk: "+headGap);
      assert.ok(sideGap>.2 && sideGap<.7,boat.id+" gap to boarding finger: "+sideGap);
      banks.add(Math.sign(across));
    }
    assert.equal(banks.size,2);
  }
});

test("a full-size Harbor RIB has wet, obstruction-free passage out of both installed marina basins",async()=>{
  await RAPIER.init();
  const world=makeWorld({objects:items.filter(o=>o.solid && (o.terrain||o.model||o.parts.length))});
  try {
    for(const [id,,yaw,path] of basins) {
      const place=pose(id,yaw);
      for(let i=1;i<path.length;i++) {
        const a=place(...path[i-1]),b=place(...path[i]),dx=b[0]-a[0],dz=b[1]-a[1];
        const n=Math.ceil(Math.hypot(dx,dz)/2),angle=Math.atan2(dx,dz);
        for(let step=0;step<=n;step++) {
          const x=a[0]+dx*step/n,z=a[1]+dz*step/n;
          for(const side of [-1.55,0,1.55]) {
            const px=x+side*Math.cos(angle),pz=z-side*Math.sin(angle);
            proche(waterSurfaceAt(water,px,pz),0);
            assert.ok(bed(px,pz)<-1.5,id+" shallow approach at "+[px,pz]);
          }
          const blocked=world.intersectionWithShape({x,y:.6,z},{x:0,y:Math.sin(angle/2),z:0,w:Math.cos(angle/2)},new RAPIER.Cuboid(2.99/2,1,8.05/2));
          assert.equal(blocked?.parent().userData.id,undefined,id+" hull clearance at "+[x,z]);
        }
      }
    }
    const start=byId("regional-public-marina-berth"),[x,z]=pose("sd-yacht-club",24)(0,37);
    proche(start.position[0],x);proche(start.position[2],z);proche(start.position[1],0);proche(start.yaw,24);
    assert.ok(!start.solid && start.piece==="naval-berth");
  } finally {world.free();}
});

test("the Embarcadero piers use the documented 1:8 decks, separate berth faces and a connected shore walk",()=>{
  const walk=byId("bin-marina-embarcadero-walk"),top=walk.position[1]+walk.size[1];
  const shelf=landSurvey([byId("bin-marina-embarcadero-shore")]);
  for(const id of ["b-street-cruise-pier","broadway-pier"]) {
    const site=sanDiegoWaterfront.find(s=>s.id===id),{x,z}=region.project(site.lon,site.lat);
    const deck=byId("bin-marina-"+id),hall=byId(deck.id+"-hall");
    assert.ok(regionalWaterfrontViews[id] && hall.solid && hall.size[2]<deck.size[2]);
    proche(deck.size[0],site.dimensions.pierLengthM/8);proche(deck.size[2],site.dimensions.pierWidthM/8);
    proche(deck.position[0]+deck.size[0]/2,x);proche(deck.position[2],z);proche(deck.position[1]+deck.size[1],top);
    proche(walk.position[0]-walk.size[0]/2,x);
    assert.ok(Math.abs(z-walk.position[2])<walk.size[2]/2 && shelf(x+3,z)>.7);
    assert.ok(hall.position[0]-hall.size[0]/2>deck.position[0]-deck.size[0]/2+1.5,"bay-end court");
  }
});

test("each new solid waterfront fixture clears the existing physical streets, buildings and airfield assets",async()=>{
  await RAPIER.init();
  const isNew=o=>o.id.startsWith("bin-marina-") || o.id.startsWith("marina-moored-");
  const previous=items.filter(o=>!isNew(o) && o.solid && !o.id.startsWith("binational-land"));
  const world=makeWorld({objects:previous});
  try{
    for(const o of items.filter(o=>isNew(o)&&o.solid)){
      for(const part of o.parts.filter(p=>p.solid!==false)){
        const {position:[x,y,z],size:[w,h,d],yaw}=partTransform(o,part);
        const hit=world.intersectionWithShape({x,y,z},{x:0,y:Math.sin(yaw/2),z:0,w:Math.cos(yaw/2)},new RAPIER.Cuboid(w/2,h/2,d/2));
        assert.equal(hit?.parent().userData.id,undefined,o.id+" overlaps an existing fixture");
      }
    }
  }finally{world.free();}
});
