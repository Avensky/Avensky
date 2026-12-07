import {readFileSync, writeFileSync} from "node:fs";
import {parseLayout,emptyLayout} from "../frontend/src/worldBuilder/document/layoutDocument.ts";
import {parseMapDocument,withLayoutMap} from "../frontend/src/worldBuilder/document/mapDocument.ts";
import {geoBounds,ground,waterAt} from "../frontend/src/worldBuilder/generation/miniSanDiegoGeo.ts";
import {miniSanDiegoRoads} from "../frontend/src/worldBuilder/generation/miniSanDiegoRoads.ts";
import {miniSanDiegoScenery} from "../frontend/src/worldBuilder/generation/miniSanDiegoScenery.ts";
import {regionalRelief} from "../frontend/src/worldBuilder/generation/regionalRelief.ts";

import {plantedParkway} from "../frontend/src/worldBuilder/generation/plantedParkway.ts";
import {torreyOverlook} from "../frontend/src/worldBuilder/generation/torreyOverlook.ts";
import {coveTerrain,shoresLookout} from "../frontend/src/worldBuilder/generation/laJollaShore.ts";
import {sanDiegoEarthworks} from "../frontend/src/worldBuilder/generation/sanDiegoEarthworks.ts";

const network=miniSanDiegoRoads(),scenery=miniSanDiegoScenery(network);
const {west:x0,east:x1,north:z0,south:z1}=geoBounds;
const {land,waters}=regionalRelief({prefix:"sd",bounds:{x0,x1,z0,z1},
  mergeFlatSeabed:true,
  tidalShore:{x0:-1345,x1:-1040,z0:-2110,z1:-1760},
  detail:{x0:-1130,x1:-925,z0:-1860,z1:-1620,spacing:30},
  xCuts:[-1090,-1040,-990,-620,-490,-370,-265,-185,-135,-97,-62,-32,0,30,70,105,145,190,250,335],
  zCuts:[-1755,-1700,-1650,-440,-360,-280,-215,-155,-110,-75,-40,-10,25,56,85,117,150,215,290],
  roads:network.gradingPaths,openings:scenery.cutouts,elevation:(x,z)=>scenery.terrainHeight(x,z,ground(x,z)), water:waterAt});
land.push(coveTerrain(land));
const lookout=shoresLookout(land);
const turnout=torreyOverlook(network.objects,land);
const banks=sanDiegoEarthworks(network.gradingPaths,land);
scenery.settle([...land, ...banks], network.objects.filter(o => o.piece === "sidewalk"), waters);
const parkway=plantedParkway(network.interchange,[...land,...banks]);
const layout={...emptyLayout("mini_san_diego"),title:"Mini San Diego",base:"replace",ground:false,repeat:false,
  spawns:network.spawns,objects:[...network.objects,...scenery.objects,lookout,turnout,...parkway,...land,...banks,...waters],groups:scenery.groups};
const document=withLayoutMap({schema_version:2,map_id:layout.map_id,sky:"foggy_day",
  coordinate_system:{units:"meters",up_axis:"y",forward_axis:"+z"},cell:[1000,1000],
  surface:{road_y:0},layout:{kind:"fixed_grid",origin:[0,0],size:[1,1]},visuals:[],roads:[],buildings:[],
  metadata:{name:layout.title,description:"From the downtown waterfront to La Jolla and Los Peñasquitos Canyon, with a bay bridge, airport and Pacific sunsets."}},layout);
try {parseMapDocument(document);} catch(error) {
  for(const object of layout.objects) {
    try {parseLayout({...emptyLayout(layout.map_id),objects:[object]});}
    catch(cause){throw Error("Invalid generated "+object.id,{cause});}
  }
  throw error;
}
const json=JSON.stringify(document)+"\n";
const file=new URL("../avenlab-server/src/assets/blocks/mini_san_diego_colliders.json",import.meta.url);
if(process.argv.includes("--check")){
  if(readFileSync(file,"utf8")!==json) throw Error("Rebuild Mini San Diego with node scripts/build-mini-san-diego.mjs");
} else writeFileSync(file,json);
console.log(layout.title,{objects:layout.objects.length,roadAlignments:network.paths.length,landTiles:land.length,waterTiles:waters.length,bytes:Buffer.byteLength(json)});
