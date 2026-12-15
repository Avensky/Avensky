import {compactSubmergedGrids} from '../frontend/src/worldBuilder/generation/submergedGrids.mjs';
import {compactBayFloor,sweetwaterGround} from '../frontend/src/worldBuilder/generation/sweetwaterGround.mjs';
import {centralDistricts,openColumbiaStreet} from "./central-san-diego.mjs";
import {installOtayFork} from '../frontend/src/worldBuilder/generation/southBayOtay.ts';
import {applySouthBayCoast,resolveSouthBayFloor} from "../frontend/src/worldBuilder/generation/southBayCoast.mjs";
import {applySouthBayRiverCrossings} from "../frontend/src/worldBuilder/generation/southBayRiverCrossings.mjs";
import {applyBayTunnels} from "../frontend/src/worldBuilder/generation/bayTunnels.mjs";
import {southBayMarinaObjects} from "../frontend/src/worldBuilder/generation/southBayMarinas.ts";
import {regionalTransit} from "../frontend/src/worldBuilder/generation/regionalTransit.ts";
import {regionalExpansion} from "../frontend/src/worldBuilder/generation/regionalExpansion.ts";
import {readFileSync, writeFileSync} from "node:fs";
import {emptyLayout, parseLayout, layoutShapeCount, MAX_LAYOUT_BYTES, MAX_LAYOUT_OBJECTS, layoutShapeLimit} from "../frontend/src/worldBuilder/document/layoutDocument.ts";
import {parseMapDocument, withLayoutMap} from "../frontend/src/worldBuilder/document/mapDocument.ts";
import {regionalRelief} from "../frontend/src/worldBuilder/generation/regionalRelief.ts";
import {region, ground, waterAt} from "../frontend/src/worldBuilder/generation/binationalGeo.ts";
import {regionalAirportObjects, regionalAirportSites} from "../frontend/src/worldBuilder/generation/regionalAirports.ts";
import {binationalRoads} from "../frontend/src/worldBuilder/roads/binationalRoads.ts";
import {districtRoads, districtObjects} from "../frontend/src/worldBuilder/generation/binationalDistricts.ts";
import {regionalMarinaLand,regionalMarinaObjects} from "../frontend/src/worldBuilder/generation/regionalMarinaDistrict.ts";
import {colliderBox} from "../frontend/src/worldBuilder/generation/excavation.ts";
import {integrateSouthBayCorridors} from "../frontend/src/worldBuilder/generation/southBayCorridors.ts";
import {southBayDestinationObjects, SOUTH_BAY_PRIVATE_MALL_SHAPES} from "../frontend/src/worldBuilder/generation/southBayDestinations.ts";
import {southBaySource} from "../frontend/src/worldBuilder/generation/southBayCorridors.ts";
import {checkSouthBayBlueLine} from './south-bay-blue-line.mjs';
import {writeSouthBayNavigation} from "./build-south-bay-navigation.mjs";
import {writeSouthBayVegetation} from "./build-south-bay-vegetation.mjs";

const id="binational_practice";
const network=binationalRoads(), districts=districtRoads(), airports=regionalAirportSites(region.project);
const transit=regionalTransit(districts);
const expansion=regionalExpansion([...network.paths,...districts]);
const profiles=network.paths.map(path=>({
  ...path, elevated:false,
  points:path.points.map(([x,y,z])=>[x,y-(path.clearanceBelow ?? 0),z]),
}));
// Keep the reported airfield elevation. Terrain clipping touches every triangle
// that meets the full shoulder and apron, including runway ends between DEM samples.
const siteObjects=[];
const fieldElevation=(x,z)=>{
  const site=airports.find(site=>site.x===x && site.z===z);
  if(!site) throw Error("Missing regional airfield elevation");
  return site.airport.elevationM*region.elevationScale;
};
for(const {airport,x,z,yaw,length,width} of airports){
  const angle=yaw*Math.PI/180, sin=Math.sin(angle), cos=Math.cos(angle);
  const y=fieldElevation(x,z),side=airport.code==="TIJ"?1:-1;
  // Brown Field’s narrower apron fits its four hangars and clears the surveyed SR 905.
  for(const [key,offset,depth,breadth] of [["strip",0,length+18,width+12],["apron",side*(airport.code==="SDM"?52:64),178,airport.code==="SDM"?84:111]]){
    const cx=x+cos*offset,cz=z-sin*offset;
    profiles.push({width:breadth,elevated:false,points:[-1,1].map(end=>[cx+end*sin*depth/2,y-.04,cz+end*cos*depth/2])});
    const base=colliderBox("field-"+airport.code.toLowerCase()+"-"+key,"field-shoulder",[cx,y-1.02,cz],[breadth,.98,depth],"#777961",yaw);
    base.name=airport.code+" · graded "+key+" shoulders";
    siteObjects.push(base);
  }
}
const {west:x0,east:x1,north:z0,south:z1}=region.bounds;
const relief=regionalRelief({prefix:"binational",bounds:{x0,x1,z0,z1},xCuts:[],zCuts:[],openings:[],
  waterFromShoreTiles:true,spacing:{x:250,z:250,water:110},roads:[transit.profile,...profiles,...districts,...expansion.paths.map(p=>({...p,elevated:false}))],elevation:ground,water:waterAt});
relief.land=regionalMarinaLand(relief.land);
// Reclaim repeated label bytes for transit without changing any terrain IDs.
for(const tile of relief.land) if(tile.name==="Regional relief")tile.name="Relief";
// Preserve each water tile's stable editor ID and survey index. A short display
// label leaves room for physical waterfront facilities in the native editor.
for(const tile of relief.waters) {
  const serial=/^binational-water-(\d+)$/.exec(tile.id);
  if(serial && tile.name===tile.id) tile.name="Water "+serial[1];
}
const landmarks=districtObjects(relief.land,[...network.paths,...districts,...expansion.paths],
  transit.objects.filter(o=>o.piece==="parcel-foundation"||o.id.startsWith("mts-platform")));
const baseline={...emptyLayout(id),title:"San Diego–Baja",base:"replace",repeat:false,ground:false,
  spawns:network.spawns,objects:[...network.objects,...expansion.objects,...landmarks,...transit.objects,...regionalMarinaObjects(),...siteObjects,...regionalAirportObjects(region.project,fieldElevation),...relief.land,...relief.waters]};
const native=integrateSouthBayCorridors(baseline,network);
native.layout.objects.push(...southBayDestinationObjects(southBaySource.landmarks));
applySouthBayCoast(native.layout);
native.layout=applySouthBayRiverCrossings(native.layout);
applyBayTunnels(native.layout);
resolveSouthBayFloor(native.layout);
native.layout.objects.push(...southBayMarinaObjects());
installOtayFork(native);
openColumbiaStreet(native.layout.objects);
native.layout.objects.push(...centralDistricts());
compactBayFloor(native.layout.objects);
// Consolidate flat underwater cells more aggressively to leave room for
// the fitted ramp triangles and the optional tornado rehearsal.
compactSubmergedGrids(native.layout.objects,2);
// Fit against the same transforms used for collision and terrain queries.
// Keep the higher precision lane source for the navigation catalog.
function installationFrame(object){
  return {...object,position:object.position.map(n=>Number(n.toFixed(5))),
    size:object.size.map(n=>Number(n.toFixed(5))),yaw:Number(object.yaw.toFixed(6))};
}
native.layout.objects.push(...sweetwaterGround(native.layout.objects.map(installationFrame)));
native.objects=native.layout.objects;
const layout=parseLayout(native.layout);
checkSouthBayBlueLine(layout.objects);
writeSouthBayNavigation(native,process.argv.includes("--check"));
const doc=parseMapDocument(withLayoutMap({schema_version:2,map_id:id,sky:"foggy_day",
  coordinate_system:{units:"meters",up_axis:"y",forward_axis:"+z"},cell:[1000,1000],surface:{road_y:0},
  layout:{kind:"fixed_grid",origin:[0,0],size:[1,1]},visuals:[],roads:[],buildings:[],
  metadata:{name:layout.title,description:"Drive Harbor Loop over Coronado Bridge and Silver Strand, then head south through Tijuana to Tecate and Ensenada."}},layout));
// Round only world transforms to ten micrometres. Keep normalized terrain
// grids at the existing terrainPatch precision so adjacent triangles still meet.
doc.authored_layout.objects=doc.authored_layout.objects.map(installationFrame);
const bytes=JSON.stringify(doc)+"\n";
// Installed worlds use the existing document/server limits. A temporary live
// editor session keeps its smaller unchanged request budget and tests a bounded
// copy of the installed corridor; it does not upload the whole regional world.
// The public mall metadata omits its three private structural mesh owners.
const shapes=layoutShapeCount(layout.objects)+SOUTH_BAY_PRIVATE_MALL_SHAPES;
if(Buffer.byteLength(bytes)>MAX_LAYOUT_BYTES || layout.objects.length>MAX_LAYOUT_OBJECTS || shapes>layoutShapeLimit(layout))
  throw Error("Regional world exceeds installed limits: "+Buffer.byteLength(bytes)+" bytes / "+layout.objects.length+" objects / "+shapes+" shapes");
const path=new URL("../avenlab-server/src/assets/blocks/"+id+"_colliders.json",import.meta.url);
const sections=new URL("../frontend/src/worldBuilder/roads/regionalSections.json",import.meta.url);
const profilesJSON=JSON.stringify(network.sections,null,2)+"\n";
if(process.argv.includes("--check")){
  if(readFileSync(sections,"utf8")!==profilesJSON)throw Error("Rebuild the regional lane profiles");
  const saved=readFileSync(path,"utf8");
  if(saved!==bytes){
    const current=new Map(JSON.parse(saved).authored_layout.objects.map(o=>[o.id,JSON.stringify(o)]));
    const changes=[];
    for(const object of doc.authored_layout.objects){
      if(current.get(object.id)!==JSON.stringify(object))changes.push(object.id);
      current.delete(object.id);
    }
    changes.push(...current.keys());
    throw Error("Rebuild the regional practice map. Changed objects ("+changes.length+"): "+changes.slice(0,16).join(", "));
  }
}else { writeFileSync(path,bytes); writeFileSync(sections,profilesJSON); }
writeSouthBayVegetation(doc,process.argv.includes("--check"));
console.log(layout.title,{objects:layout.objects.length,shapes,land:relief.land.length,water:relief.waters.length,roads:network.paths.length,airports:airports.length,bytes:Buffer.byteLength(bytes)});
