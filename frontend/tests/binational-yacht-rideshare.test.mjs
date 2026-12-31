import test from "node:test";
import assert from "node:assert/strict";
import { emptyLayout, layoutJSON, parseLayoutText } from "../src/worldBuilder/document/layoutDocument.ts";
import { terrainPatch } from "../src/worldBuilder/document/terrainGrid.ts";
import { colliderBox } from "../src/worldBuilder/generation/excavation.ts";
import {
  regionalYachtRideShareStops, regionalRideShareReady, rideShareWorld,
} from "../src/store/missions/regionalRideShareWorld.ts";
import { decodeDispatch } from "../src/store/missions/dispatchModel.ts";

function addClub(world,slug,x) {
  const parent="geo-yacht-"+slug,prefix=parent+"-access";
  const mk=(key,piece,p,size,solid=true)=>{
    const o=colliderBox(prefix+"-"+key,piece,p,size,"#bababa",0,solid);
    o.name=key;
    return o;
  };
  const objects=[
    mk("pickup-curb","sidewalk",[x,1,0],[1.5,.11,7.2]),
    mk("lot-apron","garage-apron",[x+18,1,-8],[16,.22,18]),
    mk("visitor-road-0","excavated-road",[x-10,1,-8],[8,.4,20]),
    ...Array.from({length:8},(_,i)=>mk("lot-bay-s"+i,"parking-bay",[x+18,1,-8],[2.9,.02,5.3],false)),
    terrainPatch(prefix+"-passenger-walk","Club pedestrian path",[
      [[x+2,1,-8],[x+4,1,-8]],
      [[x+2,1,-2],[x+4,1,-2]],
    ],"#c0aa90","terrain-grid","firm"),
  ];
  return {...world,objects:[...world.objects,...objects],groups:[
    ...(world.groups??[]),
    {id:parent,name:slug+" · editable club",kind:"district",parentId:null,objectIds:[]},
    {id:prefix,name:"Visitor parking",kind:"block",parentId:parent,
      objectIds:objects.map(o=>o.id)},
  ]};
}

const world = (names=["silver-gate-yacht-club","coronado-yacht-club"],xs=[300,100]) => {
  let w={...emptyLayout("binational_practice"),repeat:false,ground:false,groups:[]};
  for(let i=0;i<names.length;i++)w=addClub(w,names[i],xs[i]);
  return w;
};
const snapshot=(layout,revision="admitted-abc")=>({
  map_id:layout.map_id,map_revision:revision,authored_layout:layout,land_tornado:false,
});

test("admitted regional yacht clubs yield stable pickup curbs with named directions",()=>{
  const doc=world(), before=layoutJSON(doc);
  const stops=regionalYachtRideShareStops(doc);
  assert.equal(stops.length,2);
  assert.deepEqual(stops.map(s=>s.id),["geo-yacht-coronado-yacht-club-access","geo-yacht-silver-gate-yacht-club-access"]);
  assert.deepEqual(stops.map(s=>s.position),[[100,1.11,0],[300,1.11,0]]);
  assert.ok(stops.every(s=>s.label.includes("editable club")));
  assert.equal(layoutJSON(doc),before);
  assert.equal(regionalRideShareReady(snapshot(doc)),true);
  assert.equal(rideShareWorld(snapshot(doc)),true);
  assert.deepEqual(regionalYachtRideShareStops(parseLayoutText(layoutJSON(doc))),stops);
});

test("regional Ride Share will not offer a ride from an incomplete, duplicated, or unsupported map",()=>{
  const doc=world();
  const drop=(test)=>({...doc,objects:doc.objects.filter(o=>!test(o))});
  assert.equal(regionalYachtRideShareStops(drop(o=>o.id.endsWith("passenger-walk"))).length,0);
  assert.equal(regionalYachtRideShareStops(drop(o=>o.id.endsWith("pickup-curb"))).length,0);
  assert.equal(regionalYachtRideShareStops(drop(o=>o.id.includes("lot-bay-s2"))).length,0);
  assert.equal(regionalYachtRideShareStops(drop(o=>o.id.endsWith("visitor-road-0"))).length,0);
  assert.equal(regionalRideShareReady(snapshot(world(["silver-gate-yacht-club"],[100]))),false);
  assert.equal(regionalRideShareReady(snapshot(world(undefined,[100,125]))),false);
  assert.equal(regionalRideShareReady(snapshot(doc,"")),false);
  assert.equal(regionalRideShareReady({ ...snapshot(doc),map_id:"harbor_loop" }),false);
  assert.equal(regionalRideShareReady(snapshot({...doc,repeat:true})),false);
  assert.equal(rideShareWorld({map_id:"harbor_loop",land_tornado:true}),true);
  assert.equal(rideShareWorld({map_id:"harbor_loop",land_tornado:false}),false);
});

test("the server's regional NPC-only board uses the existing typed Ride Share phone contract",()=>{
  const empty={
    calls:[],loads:[],calling:false,attaching:false,pulling:false,can_call:false,
    can_rescue:false,dispatch:null,helper:null,
    yard:{held:false,bay:null,x:0,z:0,can_reclaim:false,can_tow:false,abandon_in:null},
    freight:{offers:[],pickup:[0,0,0],eligible:false,active:null,receipt:null},
    transport:{eligible:false,candidates:[],active:null},
    taxi:{available:false,can_enter_home:false,active:null},
    rideshare:{eligible:true,capacity:4,on_shift:true,shift_id:"shift-club",active:null,
      offers:[{id:"shift-club-0-2",live:false,party_size:2,fare:51,
        pickup:{label:"Coronado Yacht Club · guest pickup",position:[100,1.11,0]},
        dropoff:{label:"Silver Gate Yacht Club · guest pickup",position:[300,1.11,0]}}],
      receipt:null},
    rideshare_cars:[],
  };
  assert.equal(decodeDispatch(empty),empty);
  assert.equal(decodeDispatch({...empty,rideshare:{
    ...empty.rideshare,
    offers:[{...empty.rideshare.offers[0],party_size:0}],
  }}),null);
  assert.equal(decodeDispatch({...empty,rideshare:{
    ...empty.rideshare,
    offers:[{...empty.rideshare.offers[0],pickup:{label:"Spoofed",position:[NaN,0,0]}}],
  }}),null);
});
