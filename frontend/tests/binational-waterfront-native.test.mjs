import assert from "node:assert/strict";
import test from "node:test";
import {readFileSync} from "node:fs";
import RAPIER from "@dimforge/rapier3d-compat";
import {makeWorld} from "./fixtures/threeCityCollisionWorld.mjs";
import {parseMapDocument} from "../src/worldBuilder/document/mapDocument.ts";
import {partTransform} from "../src/worldBuilder/document/layoutDocument.ts";
import {modelAsset} from "../src/worldBuilder/models/modelCatalog.ts";
import {region} from "../src/worldBuilder/generation/binationalGeo.ts";
import {bankBoats} from "../src/worldBuilder/generation/marinaBoatBank.ts";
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

// Resolve the actual catalog triangles, including separate rectangles inside a
// compact bank. The full bank's bounding box also includes navigable water.
function floorRectangles(object) {
  if (!object.model) return object.parts.filter(p=>p.solid!==false)
    .map(p=>({id:object.id,...partTransform(object,p)}));
  const asset=modelAsset(object.model.asset);
  assert.ok(asset,object.model.asset);
  const result=[],yaw=object.yaw*Math.PI/180,c=Math.cos(yaw),s=Math.sin(yaw);
  for (const mesh of asset.colliders.filter(m=>m.role==="floor")) {
    const parent=mesh.vertices.map((_,i)=>i),used=new Set(mesh.indices.flat());
    const root=i=>{
      while (parent[i]!==i) {parent[i]=parent[parent[i]];i=parent[i];}
      return i;
    };
    for (const [a,b,d] of mesh.indices) {parent[root(b)]=root(a);parent[root(d)]=root(a);}
    const groups=new Map();
    for (const i of used) {
      const id=root(i);
      if (!groups.has(id)) groups.set(id,[]);
      groups.get(id).push(mesh.vertices[i].map((v,k)=>v*object.size[k]/asset.size[k]));
    }
    for (const points of groups.values()) {
      const min=[0,1,2].map(k=>Math.min(...points.map(p=>p[k])));
      const max=[0,1,2].map(k=>Math.max(...points.map(p=>p[k])));
      // Each component is a closed rectangular floor slab, not a bounding box
      // invented around several disconnected finger decks.
      assert.equal(points.length,8,"one measured floor box per component");
      assert.ok(points.every(p=>p.every((v,k)=>Math.abs(v-min[k])<1e-5 || Math.abs(v-max[k])<1e-5)));
      const [x,y,z]=min.map((v,k)=>(v+max[k])/2);
      result.push({id:object.id,position:[object.position[0]+c*x+s*z,object.position[1]+y,
        object.position[2]-s*x+c*z],size:min.map((v,k)=>max[k]-v),yaw});
    }
  }
  return result;
}

function dockBank(prefix,j) {
  const object=byId(prefix+"walk-"+j),surfaces=floorRectangles(object);
  const compound=object.model?.asset.startsWith("lsp-marina-regional-bank-");
  assert.equal(surfaces.length,compound?11:1);
  const spine=surfaces.toSorted((a,b)=>b.size[2]-a.size[2])[0];
  proche(spine.size[0],2.1);
  const fingers=compound ? surfaces.filter(o=>o!==spine)
    : items.filter(o=>o.id.startsWith(prefix+"finger-"+j+"-")).flatMap(floorRectangles);
  assert.equal(fingers.length,10);
  const c=Math.cos(spine.yaw),s=Math.sin(spine.yaw);
  for (const finger of fingers) {
    const across=(finger.position[0]-spine.position[0])*c-(finger.position[2]-spine.position[2])*s;
    finger.side=across<0?0:2;
    proche(finger.size[2],1.3);
    if (compound) {
      proche(finger.size[0],6.85);
      proche(Math.abs(across)-finger.size[0]/2,spine.size[0]/2);
    }
  }
  return {object,spine,fingers};
}

test("floating pontoons and finger decks meet the shore walk and clear the installed regional bed",()=>{
  for(const [id,short,yaw] of basins) {
    const place=pose(id,yaw),prefix="bin-marina-"+short+"-";
    assert.ok(regionalWaterfrontViews[id]);
    const quay=byId(prefix+"quay"),landing=place(0,1);
    const top=o=>o.position[1]+o.size[1];
    const site=items.filter(o=>o.id.startsWith(prefix));
    proche(top(quay),.75);
    const deckBanks=[0,1].map(j=>dockBank(prefix,j));
    const fingerDecks=deckBanks.flatMap(b=>b.fingers);
    assert.equal(fingerDecks.length,20);
    for(const dock of site.filter(o=>o.piece==="pier" || o===quay)) {
      const bb=bed.footprint(dock.position[0],dock.position[2],dock.size[0],dock.size[2],dock.yaw);
      assert.ok(bb.high <= top(dock)-.01, dock.id+" buried at "+bb.high);
      proche(top(dock),top(quay));
    }
    for (const deck of deckBanks.flatMap(b=>[b.spine,...b.fingers])) {
      const bb=bed.footprint(deck.position[0],deck.position[2],deck.size[0],deck.size[2],deck.yaw*180/Math.PI);
      assert.ok(bb.high<=deck.position[1]+deck.size[1]/2-.01,deck.id+" deck buried at "+bb.high);
      proche(deck.position[1]+deck.size[1]/2,top(quay));
    }
    for(let j=0;j<2;j++) {
      const {spine:walk,fingers}=deckBanks[j],angle=yaw*Math.PI/180;
      const entry=[walk.position[0]-Math.sin(angle)*walk.size[2]/2,walk.position[2]-Math.cos(angle)*walk.size[2]/2];
      proche(Math.hypot(entry[0]-landing[0],entry[1]-landing[1]),19);
      for(const finger of fingers){
        const across=(finger.position[0]-walk.position[0])*Math.cos(angle)-(finger.position[2]-walk.position[2])*Math.sin(angle);
        assert.ok(Math.abs(across)<=walk.size[0]/2+finger.size[0]/2+.006 && Math.abs(across)>4);
      }
    }
    const boats=items.filter(o=>o.id.startsWith("marina-moored-"+short+"-"));
    const banks=site.filter(o=>o.piece.startsWith("stage-berth-bank-"));
    assert.equal(banks.length,4);
    assert.equal(boats.length,4);
    for(const bank of banks) {
      const [walkIndex,side]=bank.id.split("-").slice(-2);
      const hulls=bankBoats(bank);
      assert.ok(hulls?.length,bank.id);
      const independent=boats.filter(b=>b.id.split("-").at(-3)===walkIndex && b.id.endsWith("-"+side));
      assert.equal(hulls.length+independent.length,10,bank.id+" occupied slips");
      const fingers=deckBanks[Number(walkIndex)].fingers.filter(o=>o.side===Number(side));
      const angle=yaw*Math.PI/180,c=Math.cos(angle),s=Math.sin(angle);
      const spine=deckBanks[Number(walkIndex)].spine;
      const stations=[];
      for(const boat of [...hulls,...independent]) {
        const profile=craftProfiles.find(craft=>craft.id===boat.piece);
        const heading=(boat.yaw-profile.modelYaw)*Math.PI/180;
        const across=(boat.position[0]-spine.position[0])*c-(boat.position[2]-spine.position[2])*s;
        const beam=Math.min(boat.size[0],boat.size[2]),len=Math.max(boat.size[0],boat.size[2]);
        proche(-Math.sign(across)*(Math.sin(heading)*c-Math.cos(heading)*s),1);
        proche(Math.abs(across)-spine.size[0]/2-len/2,.45);
        const distances=fingers.map(f=>Math.abs((boat.position[0]-f.position[0])*s+(boat.position[2]-f.position[2])*c));
        const gap=Math.min(...distances)-.65-beam/2;
        assert.ok(gap>.2 && gap<.7,boat.id+" finger gap "+gap);
        const survey=bed.footprint(boat.position[0],boat.position[2],boat.size[0],boat.size[2],boat.yaw);
        assert.ok(survey.high<boat.position[1]-.08,boat.id+" below keel clearance: "+(boat.position[1]-survey.high));
        proche(waterSurfaceAt(water,boat.position[0],boat.position[2]),0);
        stations.push({v:boat.position[0]*s+boat.position[2]*c,beam});
      }
      stations.sort((a,b)=>a.v-b.v);
      for(let i=1;i<stations.length;i++) assert.ok(stations[i].v-stations[i-1].v>(stations[i].beam+stations[i-1].beam)/2+.45,bank.id+" hulls touch");
    }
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
    const deckBanks=[0,1].map(j=>dockBank("bin-marina-"+short+"-",j));
    for(const boat of boats) {
      const [walkIndex,fingerIndex,side]=boat.id.split("-").slice(-3);
      const {spine:walk,fingers}=deckBanks[Number(walkIndex)];
      const yaw=walk.yaw, c=Math.cos(yaw), s=Math.sin(yaw);
      const finger=fingers.filter(f=>f.side===Number(side)).toSorted((a,b)=>
        (a.position[0]-b.position[0])*s+(a.position[2]-b.position[2])*c)[Number(fingerIndex)];
      assert.ok(finger,"physical boarding finger for "+boat.id);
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

test("compact boat banks follow editing transforms and match every fitted collision part",()=>{
  const imported=parseMapDocument(JSON.parse(JSON.stringify(map)),map.map_id).authored_layout;
  for(const bank of imported.objects.filter(o=>o.piece.startsWith("stage-berth-bank-"))) {
    const changed={...bank,position:[-13,5,8],size:[bank.size[0]*1.2,bank.size[1]*.8,bank.size[2]*1.13],yaw:123};
    const boats=bankBoats(changed);
    let count=0;
    for(const boat of boats) for(const part of boat.parts.filter(p=>p.solid!==false)) {
      const native=partTransform(boat,part),actual=partTransform(changed,changed.parts[count++]);
      for(const axis of [0,1,2]) {
        proche(actual.size[axis],native.size[boat.piece==="stage-iolla"?[2,1,0][axis]:axis]);proche(actual.position[axis],native.position[axis]);
      }
      proche(actual.yaw+(boat.piece==="stage-iolla"?Math.PI/2:0),native.yaw);
    }
    assert.equal(count,changed.parts.length);
    assert.equal(bankBoats({...bank,parts:[]}),undefined);
    const invalid=structuredClone(bank);invalid.parts[1].size[2]/=2;
    assert.equal(bankBoats(invalid),undefined);
  }
});

test("a full-size Harbor RIB has wet, obstruction-free passage out of both installed marina basins",async()=>{
  await RAPIER.init();
  const world=makeWorld({objects:items.filter(o=>o.solid && (o.terrain||o.model||o.parts.length))});
  try {
    for(const [id,,yaw,approach] of basins) {
      for(const path of [approach,...[-1,1].map(side=>[[38*side,9],[38*side,54],[0,53],...approach.slice(1)])]){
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

test("Celebrity lies alongside B Street at pier scale and both piers have a clear departure into the bay",async()=>{
  const ship=byId("marina-moored-b-street-celebrity"), pier=byId("bin-marina-b-street-cruise-pier");
  const profile=craftProfiles.find(p=>p.id==="stage-celebrity-cruise");
  const source=stagingSceneryFor(profile.id), scale=pier.size[0]/304;
  assert.equal(ship.piece,source.id);
  assert.ok(ship.solid && ship.parts.some(p=>p.solid!==false));
  for(const axis of [0,1,2]) proche(ship.size[axis],source.size[axis]*scale);
  proche(ship.position[1],-profile.draft*scale);
  proche(Math.sin((ship.yaw-profile.modelYaw)*Math.PI/180),-1);
  const [length,height,beam]=ship.size;
  const gap=pier.position[2]-pier.size[2]/2-ship.position[2]-beam/2;
  assert.ok(gap>.2 && gap<.5,"clearance from the full visual envelope to the pier");
  assert.ok(Math.abs(ship.position[0]-pier.position[0])<=length*.1);
  const view=regionalWaterfrontViews["b-street-cruise-pier"];
  assert.ok(view.eye[2]<ship.position[2] && view.target[2]<pier.position[2],"near-side view of the moored liner");

  await RAPIER.init();
  const world=makeWorld({objects:items});
  const seabed=landSurvey(items.filter(o=>o.piece==="terrain-grid"));
  const envelope=new RAPIER.Cuboid(length/2,height/2,beam/2);
  try {
    for(const [id,side] of [["b-street-cruise-pier",-1],["broadway-pier",1]]) {
      const deck=byId("bin-marina-"+id),occupied=deck===pier;
      const x=occupied?ship.position[0]:deck.position[0]-3;
      const z=occupied?ship.position[2]:deck.position[2]+side*((deck.size[2]+beam)/2+gap);
      // Head west clear of the piers, turn through a 42 m radius, then
      // enter the shared north–south fairway. Broadway keeps its own approach.
      const route=[];
      for(let d=0;d<=45;d++) route.push([x-d,z,0]);
      for(let deg=1;deg<=90;deg++) {
        const turn=deg*Math.PI/180;
        route.push([x-45-42*Math.sin(turn),z+42*(1-Math.cos(turn)),deg]);
      }
      for(let d=1;d<=22;d++) route.push([x-87,z+42+d,90]);
      for(const [cx,cz,yaw] of route) {
        const angle=yaw*Math.PI/180,c=Math.cos(angle),s=Math.sin(angle);
        for(const dx of [-length/2,0,length/2]) for(const dz of [-beam/2,0,beam/2])
          proche(waterSurfaceAt(water,cx+c*dx+s*dz,cz-s*dx+c*dz),0);
        const survey=seabed.footprint(cx,cz,length,beam,yaw);
        assert.ok(survey && survey.high<ship.position[1]-.14,id+" keel clearance at "+[cx,cz]);
        const hit=world.intersectionWithShape({x:cx,y:ship.position[1]+height/2,z:cz},
          {x:0,y:Math.sin(angle/2),z:0,w:Math.cos(angle/2)},envelope,undefined,undefined,undefined,undefined,
          collider=>!occupied || collider.parent().userData.id!==ship.id);
        assert.equal(hit?.parent().userData.id,undefined,id+" obstructed at "+[cx,cz]);
      }
    }
  } finally {world.free();}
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

test("restaurant yacht lies broadside to its terrace with a continuous passenger walk through the doorway",async()=>{
  const place=pose("sd-yacht-club",24), guest=byId("marina-moored-restaurant-sdyc-guest");
  const waiting=byId("marina-moored-restaurant-sdyc-hold"), gangway=byId("bin-marina-sdyc-guest-gangway");
  const house=byId("bin-marina-sdyc-shore-house"),quay=byId("bin-marina-sdyc-quay");
  assert.equal(guest.piece,"stage-marina-stepped-glass-superyacht");
  assert.equal(waiting.piece,"stage-yacht");
  proche(guest.size[2],15);proche(waiting.size[2],10);
  proche(guest.yaw,114);proche(waiting.yaw,-156);
  const v=-1.6+.16+guest.size[0]/2;
  for(const [vessel,u,z] of [[guest,1,v],[waiting,-5.8,29]]) {
    const [px,pz]=place(u,z);
    proche(vessel.position[0],px);proche(vessel.position[2],pz);
    const survey=bed.footprint(px,pz,vessel.size[0],vessel.size[2],vessel.yaw);
    assert.ok(survey.high<vessel.position[1]-.18);
  }
  await RAPIER.init();
  const world=makeWorld({objects:items});
  try {
    let prior, encountered=new Set();
    for(let k=0;k<=100;k++) {
      // Start on the exposed aft deck. Walk forward from the club terrace into
      // the dining room. Every sample supports two feet and a standing guest.
      const localV=v+(-8.7-v)*k/100, heights=[];
      for(const u of [-5.28,-4.92]) {
        const [x,z]=place(u,localV);
        const ray=new RAPIER.Ray({x,y:1.85,z},{x:0,y:-1,z:0});
        const hit=world.castRay(ray,2,true),id=hit?.collider.parent().userData.id;
        assert.ok([guest.id,gangway.id,quay.id].includes(id),"lost boarding surface at "+[u,localV]+": "+id);
        const y=1.85-hit.toi;
        heights.push(y);encountered.add(id);
      }
      const [x,z]=place(-5.1,localV),floor=heights[0];
      const blocked=world.intersectionWithShape({x,y:floor+.96,z},{x:0,y:0,z:0,w:1},new RAPIER.Capsule(.59,.32));
      assert.equal(blocked?.parent().userData.id,undefined,"passenger blocked at "+localV);
      if(prior!==undefined) assert.ok(Math.abs(heights[0]-prior)<.06);
      proche(heights[0],heights[1]);prior=heights[0];
    }
    assert.deepEqual(encountered,new Set([guest.id,gangway.id,quay.id]));
    assert.ok(house.solid && items.filter(o=>o.piece==="stage-prop-203"&&o.id.includes("sdyc")).length===3);
  } finally { world.free(); }
});

test("visiting yachts have a clear holding lane, turn, and broadside approach at the restaurant",async()=>{
  await RAPIER.init();
  const world=makeWorld({objects:items}),place=pose("sd-yacht-club",24);
  const guest=byId("marina-moored-restaurant-sdyc-guest"), waiting=byId("marina-moored-restaurant-sdyc-hold");
  try {
    for(const [boat,arriving] of [[guest,false],[waiting,true]]) {
      const [beam,height,length]=boat.size,radius=arriving?6.8:4.8,centre=1;
      // A departing vessel eases off the face while still parallel. Turn only
      // after clearing the wharf. The incoming yacht runs this sequence in reverse.
      const v=-1.6+.16+beam/2,route=[];
      for(let step=0;step<=36;step++)route.push([centre,v+(8-v)*step/36,90]);
      const sign=arriving?-1:1;
      for(let degree=1;degree<=90;degree++) {
        const a=degree*Math.PI/180;
        route.push([centre+sign*radius*Math.sin(a),8+radius*(1-Math.cos(a)),90-sign*degree]);
      }
      for(let d=0;d<=68;d++)route.push([centre+sign*radius,8+radius+d,arriving?180:0]);
      for(const [u,localV,localYaw] of route) {
        const [cx,cz]=place(u,localV),yaw=24+localYaw,angle=yaw*Math.PI/180;
        const survey=bed.footprint(cx,cz,beam,length,yaw);
        assert.ok(survey && survey.high<boat.position[1]-.14,"under-keel clearance at "+[u,localV]);
        for(const side of [-beam/2,beam/2]) for(const end of [-length/2,length/2])
          proche(waterSurfaceAt(water,cx+side*Math.cos(angle)+end*Math.sin(angle),cz-side*Math.sin(angle)+end*Math.cos(angle)),0);
        const hit=world.intersectionWithShape({x:cx,y:boat.position[1]+height/2,z:cz},
          {x:0,y:Math.sin(angle/2),z:0,w:Math.cos(angle/2)},new RAPIER.Cuboid(beam/2,height/2,length/2),
          undefined,undefined,undefined,undefined,collider=>{
            const id=collider.parent().userData.id;
            // The boarding bridge intentionally meets the guest's hull at the
            // face. The waiting vessel arrives only after that guest has left.
            return id!==boat.id && !(localV<1 && id==="bin-marina-sdyc-guest-gangway") &&
              !(arriving && id===guest.id);
          });
        assert.equal(hit?.parent().userData.id,undefined,boat.name+" obstructed at "+[u,localV,localYaw]);
      }
    }
  } finally { world.free(); }
});
