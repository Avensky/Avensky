// Horizontal proximity only. A nearby line can run below the observed deck.
import {readFileSync} from "node:fs";
import {resolve} from "node:path";
import {fileURLToPath} from "node:url";
import {fetchSurvey,nativeSurveyURL,reviewStructures,structureURL} from "./review-interchange.mjs";

function projected(data,type) {
  if (data?.error || data?.exceededTransferLimit || data?.geometryType!==type ||
      (data.spatialReference?.latestWkid??data.spatialReference?.wkid)!==6340 || !data.features?.length)
    throw Error("Expected complete projected inventory in NAD83(2011) UTM 11N");
}
function lineDistance(x,y,paths) {
  let closest=Infinity;
  if (!paths?.length) throw Error("Missing road geometry");
  for (const path of paths) {
    if (path.length<2 || path.some(p=>p.length!==2 || !p.every(Number.isFinite))) throw Error("Invalid 2D road path");
    for (let i=1;i<path.length;i++) {
      const [a,b]=path[i-1], dx=path[i][0]-a,dy=path[i][1]-b, square=dx*dx+dy*dy;
      if (!square) continue;
      const t=Math.max(0,Math.min(1,((x-a)*dx+(y-b)*dy)/square));
      closest=Math.min(closest,Math.hypot(x-a-t*dx,y-b-t*dy));
    }
  }
  if (!Number.isFinite(closest)) throw Error("No nonzero road segment");
  return closest;
}
export function compareStructureRoads(markers,roads) {
  projected(markers,"esriGeometryPoint");
  projected(roads,"esriGeometryPolyline");
  const {candidates}=reviewStructures(markers);
  const points=new Map(markers.features.map(f=>[f.attributes.BRIDGE.trim().replace(/\s+/g," "),f.geometry]));
  const ids=new Set();
  const lines=roads.features.map(({attributes:a,geometry})=>{
    if (!Number.isSafeInteger(a.roadsegid) || a.roadsegid<=0 || ids.has(a.roadsegid) || !a.rd20full?.trim())
      throw Error("Missing road name or invalid/repeated segment identity");
    ids.add(a.roadsegid);
    return {id:a.roadsegid,name:a.rd20full,status:a.segstat?.trim()||null,
      endpointLevels:[a.f_level,a.t_level],paths:geometry?.paths};
  });
  const radiusM=12;
  return {basis:"horizontal_inventory_proximity_only",radiusM,deckMatched:false,turnsVerified:false,
    structures:candidates.map(({id,facility})=>{
      const {x,y}=points.get(id);
      if (![x,y].every(Number.isFinite)) throw Error("Invalid structure marker");
      const ordered=lines.map(({paths,...road})=>({...road,distanceM:lineDistance(x,y,paths)}))
        .sort((a,b)=>a.distanceM-b.distanceM || a.id-b.id);
      return {id,facility,nearest:ordered[0],withinRadius:ordered.filter(r=>r.distanceM<=radiusM)};
    })};
}

if (process.argv[1] && resolve(process.argv[1])===fileURLToPath(import.meta.url)) {
  const args=process.argv.slice(2);
  let inputs;
  if (args.length===1 && args[0]==="--pilot") {
    const roads=nativeSurveyURL({eastbound:true,westbound:true,tocayo:true});
    const markers=structureURL();
    markers.searchParams.set("returnGeometry","true");
    roads.searchParams.set("returnZ","false");
    for (const url of [markers,roads]) url.searchParams.set("outSR","6340");
    inputs=await Promise.all([markers,roads].map(fetchSurvey));
  } else if (args.length===2) inputs=args.map(p=>JSON.parse(readFileSync(p,"utf8")));
  else throw Error("Use --pilot or MARKERS.json ROADS.json");
  const report=compareStructureRoads(...inputs);
  console.log(JSON.stringify(report,null,2));
  if (!report.structures.length) process.exitCode=1;
}
