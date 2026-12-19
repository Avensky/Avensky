// Compare saved, normalized collision parts. A placement's yaw, scale and
// translation apply equally to its authored parts and its catalog template.
import {resolve} from "node:path";
import {fileURLToPath} from "node:url";
import {stagingScenery,stagingSceneryPieces} from "../../frontend/src/worldBuilder/props/stagingScenery.ts";
import {savedLayouts} from "./authored_tunnels.mjs";

const propIds=new Set(stagingScenery.filter(d=>d.kind==="prop").map(d=>d.id));
const defaults=new Map(stagingSceneryPieces.filter(p=>propIds.has(p.id)).map(p=>[p.id,p]));

export function comparePropParts(template,placement) {
  // Preserve multiplicity. Reordering or recoloring a piece leaves coverage intact.
  function enabled(object) {
    return object.parts.flatMap((part,index)=>object.solid!==false && part.solid!==false
      ? [{index,key:JSON.stringify([part.shape,part.position,part.size,part.rise??0])}] : []);
  }
  const expected=enabled(template), actual=enabled(placement);
  const remaining=new Map();
  for (const {key,index} of actual) {
    if (!remaining.has(key)) remaining.set(key,[]);
    remaining.get(key).push(index);
  }
  const missing=[];
  for (const {key,index} of expected) {
    if (remaining.get(key)?.length) remaining.get(key).shift();
    else missing.push(index);
  }
  const added=[...remaining.values()].flat().sort((a,b)=>a-b);
  return {defaultActive:expected.length,placedActive:actual.length,missing,added};
}

export function cityPropCollision(maps=savedLayouts()) {
  return maps.map(map=>{
    let placements=0,activeParts=0,passThrough=0;
    const overrides=[],unknown=[];
    for (const o of map.authored_layout.objects) {
      const template=defaults.get(o.piece);
      if (!template) {
        if (o.piece.startsWith("stage-prop-")) unknown.push({id:o.id,piece:o.piece});
        continue;
      }
      const parts=comparePropParts(template,o);
      placements++;
      activeParts+=parts.placedActive;
      if (!parts.placedActive) passThrough++;
      if (parts.missing.length || parts.added.length)
        overrides.push({id:o.id,piece:o.piece,label:template.label,...parts});
    }
    return {map:map.map_id,placements,activeParts,passThrough,overrides,unknown};
  });
}

if (process.argv[1] && resolve(process.argv[1])===fileURLToPath(import.meta.url)) {
  const rows=cityPropCollision();
  console.log(JSON.stringify(rows,null,2));
  if (!rows.some(row=>row.placements) || rows.some(row=>row.unknown.length)) process.exitCode=1;
}
