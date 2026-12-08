import assert from "node:assert/strict";
import test from "node:test";
import { emptyLayout, layoutJSON, parseLayoutText } from "../src/worldBuilder/document/layoutDocument.ts";
import { terrainPatch } from "../src/worldBuilder/document/terrainGrid.ts";
import { colliderBox } from "../src/worldBuilder/generation/excavation.ts";
import {
  authoredMobilityStops, distinctMobilityStops, MOBILITY_STOP_PREFIX,
} from "../src/store/missions/mobilityStopContract.ts";
import { regionalYachtRideShareStops, regionalRideShareReady } from "../src/store/missions/regionalRideShareWorld.ts";

const source=()=>({...emptyLayout("binational_practice"),repeat:false,ground:false,groups:[],objects:[]});
function withStop(doc,slug,name,x) {
  const parent="venue-"+slug, id=MOBILITY_STOP_PREFIX+slug;
  const piece=(key,kind,xyz,size,solid=true)=>{
    const item=colliderBox(id+"-"+key,kind,xyz,size,"#cccccc",0,solid);
    item.name=key;return item;
  };
  const objects=[
    piece("curb","sidewalk",[x,1,0],[1.5,.11,7.2]),
    piece("layby","garage-apron",[x+4,1,-5],[9,.22,13]),
    piece("bay-0","parking-bay",[x+5,1,-5],[2.9,.02,5.3],false),
    piece("approach-road-0","excavated-road",[x+2,1,-17],[9,.4,27]),
    terrainPatch(id+"-walk","Passenger walkway",[
      [[x+1,1,-7],[x+3,1,-7]],
      [[x+1,1,-1],[x+3,1,-1]],
    ],"#c0aa90","terrain-grid","firm"),
  ];
  return {...doc,objects:[...doc.objects,...objects],groups:[
    ...doc.groups,{id:parent,name,kind:"district",parentId:null,objectIds:[]},
    {id,name:"Pickup service",kind:"block",parentId:parent,objectIds:objects.map(o=>o.id)},
  ]};
}
const prepared=()=>withStop(withStop(source(),"research-campus","Research campus",100),
    "market-square","Market Square",400);

test("mobility-stop-v1 accepts arbitrary venues without baking map geometry or names",()=>{
  const doc=prepared(),saved=layoutJSON(doc);
  const stops=authoredMobilityStops(doc);
  assert.deepEqual(stops.map(s=>s.id),["mobility-stop-v1-market-square","mobility-stop-v1-research-campus"]);
  assert.deepEqual(stops.map(s=>s.position),[[400,1.11,0],[100,1.11,0]]);
  assert.match(stops[0].label,/Market Square/);
  assert.equal(regionalYachtRideShareStops(doc).length,2);
  assert.equal(regionalRideShareReady({map_id:doc.map_id,map_revision:"admitted",authored_layout:doc}),true);
  assert.equal(layoutJSON(doc),saved,"reading stop definitions does not edit the map");
  assert.deepEqual(authoredMobilityStops(parseLayoutText(saved)),stops);
});

test("mobility stops survive relocation and are rejected if components become invalid",()=>{
  const doc=withStop(source(),"concert-venue","Concert Hall",100);
  const original=authoredMobilityStops(doc)[0];
  const relocated={...doc,objects:doc.objects.map(o=>({
    ...o,position:[o.position[0]+300,o.position[1],o.position[2]],
  }))};
  assert.equal(authoredMobilityStops(relocated)[0].id,original.id);
  assert.equal(authoredMobilityStops(relocated)[0].position[0],400);
  for(const part of ["curb","walk","layby","bay-0","approach-road-0"]){
    const lost={...doc,objects:doc.objects.filter(o=>!o.id.endsWith("-"+part))};
    assert.equal(authoredMobilityStops(lost).length,0,"missing "+part);
  }
  const wrongParent={...doc,groups:doc.groups.map(g=>g.kind==="block"?{...g,parentId:"unknown"}:g)};
  assert.deepEqual(authoredMobilityStops(wrongParent),[]);
  const fakeRoad={...doc,objects:doc.objects.map(o=>o.id.endsWith("approach-road-0")?{
    ...o,piece:"garage-apron",
  }:o)};
  assert.equal(authoredMobilityStops(fakeRoad).length,0);
  const flyover={...doc,objects:doc.objects.map(o=>o.id.endsWith("approach-road-0")?{
    ...o,position:[o.position[0],o.position[1]+8,o.position[2]],
  }:o)};
  assert.equal(authoredMobilityStops(flyover).length,0);
  const repeat={...doc,repeat:true};
  assert.deepEqual(authoredMobilityStops(repeat),[]);
});

test("duplicate physical curbs do not create another origin or unlock a free fare",()=>{
  let doc=withStop(source(),"original","Main venue",100);
  doc=withStop(doc,"duplicate","Copy of venue",102);
  const stops=regionalYachtRideShareStops(doc);
  assert.equal(stops.length,1);
  assert.equal(regionalRideShareReady({map_id:doc.map_id,map_revision:"admitted",authored_layout:doc}),false);
  doc=withStop(doc,"other","Other venue",170);
  assert.equal(regionalYachtRideShareStops(doc).length,2);
  assert.equal(regionalRideShareReady({map_id:doc.map_id,map_revision:"admitted",authored_layout:doc}),true);
  assert.equal(distinctMobilityStops(authoredMobilityStops(doc),1).length,1);
});

test("a transport stop alone cannot claim runtime access on arbitrary or stale maps",()=>{
  const doc=prepared();
  assert.equal(regionalRideShareReady({map_id:"harbor_loop",map_revision:"admitted",authored_layout:doc}),false);
  assert.equal(regionalRideShareReady({map_id:doc.map_id,authored_layout:doc}),false);
  assert.equal(regionalRideShareReady({map_id:"mini_san_diego",map_revision:"admitted",authored_layout:doc}),false);
});
