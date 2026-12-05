import { emptyLayout, parseLayout, type V3, type WorldLayout } from "../document/layoutDocument.ts";
import { alpineAlignment, capSteps, portalScale, south } from "./alpineAlignment.ts";
import { alpineTerrain, type AlpineRecipe } from "./alpineTerrain.ts";
import { gradeSwitchbacks } from "./alpineSwitchbacks.ts";
import { COASTAL_MAP_ID } from "./coastalMap.ts";
import { colliderBox } from "./excavation.ts";
import { guardrailRun } from "./harborPieces.ts";
import { landscapeRoad } from "./lakeAster.ts";
import { fitBendJoints } from "./bendJoints.ts";
import { roadEdges } from "./roadEdges.ts";
import { summitSpine } from "./mountainPass.ts";
import { passParking } from "./passParking.ts";

function pitLane(levels: 1|2) {
  // Rotate every garage pivot, including support columns, feed posts and
  // reserved return poses. Its open end now faces the bridge approach.
  const z = south + 6;
  const garage = passParking(0,levels);
  for (const o of garage) {
    const [u,y,v] = o.position;
    o.position = [6-v,y,z+u];
    o.yaw -= 90;
  }
  garage.push(colliderBox("alpine-junction","intersection",[0,-.3,z],[12,.3,12],"#424749"),
    ...guardrailRun("pit-end",-5.55,south,-5.55,south+12,0));
  return garage;
}

export function alpineLandscape(recipe: AlpineRecipe, planOnly=false) {
  const base = alpineAlignment(recipe.seed,recipe.switchbacks);
  const spine = summitSpine(recipe.flicker,false,portalScale);
  const terrain = alpineTerrain(base,recipe.switchbacks ? {...recipe,openForest:true} : recipe,
    spine.start,spine.bank,spine.exit,planOnly);
  return {spine,terrain};
}

/** A single non-repeating, editable Free Drive project. The start stripe
 * sits on the actual viaduct, clear of the junction and both spawn poses. */
export function alpineCircuit(recipe: AlpineRecipe): WorldLayout {
  const {spine:{route,rails,lights},terrain} = alpineLandscape(recipe);
  const path = terrain.alignment;
  const stripe = colliderBox("alpine-start","bay-stripe",[0,.012,-200],[10.8,.02,.55],"#fff7d1",0,false);
  stripe.name = "Alpine Circuit · start / finish";
  const roads = landscapeRoad(path,"alpine",i => i < capSteps ? "Pine bend" : i >= path.length-1-capSteps ? "Valley descent" : recipe.switchbacks ? "Switchback pass" : "Skyline road");
  const neighbors: [V3,V3] = [[0,0,path[0][2]-10],[0,0,south+10]];
  fitBendJoints(roads,path,neighbors);
  const edges = roadEdges(path,11,(side,i)=> "ridge-rail-" + (side<0 ? "in-" : "out-") + i,
    neighbors);
  const {ground,scenery,outer} = recipe.switchbacks
    ? gradeSwitchbacks(path,terrain.ground,terrain.outer,terrain.scenery) : terrain;
  const districts = [
    ["crossing","Viaduct and tunnel",[...route,...rails,...lights,stripe]],
    ["climb","Ridge road",[...roads,...edges]],
    ["garage","Pit junction and parking",pitLane(recipe.levels)],
    ["relief","Valley and peaks",ground],
    ["grove",recipe.biome === "desert" ? "Outcrops" : "Forest",scenery],
    ...(outer.length ? [["outer-ridges","Outer ridges",outer] as const] : []),
  ] as const;
  const title = "Alpine Circuit · "+recipe.seed+(outer.length ? " · Outer ridges" : "")
    +(recipe.switchbacks ? " · Switchbacks" : recipe.openForest && recipe.biome==="forest" ? " · Open forest" : "");
  return parseLayout({...emptyLayout(COASTAL_MAP_ID),title,ground:false,repeat:false,
    objects:districts.flatMap(d=>d[2]),
    groups:districts.map(([id,name,items])=>({id,name,kind:"district",parentId:null,objectIds:items.map(o=>o.id)})),
    spawns:(["red","blue"] as const).map((team,i)=>({id:"spawn-"+team+"-1",team,position:[i ? 2.5 : -2.5,0,-209],yaw:0}))});
}
