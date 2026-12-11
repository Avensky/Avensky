// Potential close-detail requests with city distance limiting enabled.
// Each saved prop is considered once, independently of camera position.
import {resolve} from "node:path";
import {fileURLToPath} from "node:url";
import {stagingScenery} from "../../frontend/src/worldBuilder/props/stagingScenery.ts";
import {isCityScenery} from "../../frontend/src/worldBuilder/props/sceneryDetail.ts";
import inventory from "../../frontend/scripts/staging-world-models.json" with {type:"json"};
import {savedLayouts} from "./authored_tunnels.mjs";
import {indexInventory} from "./environment_cost.mjs";

export function cityPropDelivery(maps=savedLayouts(),definitions=stagingScenery,records=inventory) {
  const {byURL}=indexInventory(records);
  const catalog=new Map(definitions.filter(d=>d.kind==="prop").map(d=>[d.id,d]));
  const byRequest=new Map(), payloads=new Map(), missing=[];
  let placements=0;
  for (const map of maps) for (const item of map.authored_layout.objects) {
    const prop=catalog.get(item.piece);
    if (!prop) continue;
    placements++;
    const available=prop.urls.filter(url=>byURL.has(url));
    const [url,alternate]=[...new Set(available)];
    if (!url) {
      missing.push({map:map.map_id,id:item.id,piece:item.piece});
      continue;
    }
    const record=byURL.get(url);
    payloads.set(record.sha256,record.size);
    if (!byRequest.has(url)) byRequest.set(url,{
      url,declaredBytes:record.size,consumers:[],nodeCounts:new Map(),pieces:new Set(),
    });
    const request=byRequest.get(url);
    request.pieces.add(item.piece);
    if (prop.node!==undefined) request.nodeCounts.set(prop.node,(request.nodeCounts.get(prop.node)??0)+1);
    request.consumers.push({map:map.map_id,id:item.id,piece:item.piece,node:prop.node??null,
      preflightAlternate:alternate??null,cityProxy:isCityScenery(item.piece),authoredParts:item.parts.length});
  }
  const failures=[...byRequest.values()].map(({url,declaredBytes,consumers,nodeCounts,pieces})=>({
    url,declaredBytes,placements:consumers.length,pieces:pieces.size,
    // A missing node fails only the consumers selecting it. A late failure
    // of the URL reaches the boundary for every consumer of that URL.
    nodes:[...nodeCounts].map(([node,placements])=>({node,placements})).sort((a,b)=>a.node-b.node),
    consumers,
  }));
  return {placements,declaredBytes:[...payloads.values()].reduce((sum,n)=>sum+n,0),missing,failures};
}

if (process.argv[1] && resolve(process.argv[1])===fileURLToPath(import.meta.url)) {
  const result=cityPropDelivery();
  console.log(JSON.stringify(result,null,2));
  if (!result.placements || result.missing.length) process.exitCode=1;
}
