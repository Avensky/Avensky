/** Public metadata only. No model, texture, credential or network access. */
import { portableCanopyCost } from "./portable_canopy_cost.mjs";
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";
import { addPiece, emptyLayout } from "../../frontend/src/worldBuilder/document/layoutDocument.ts";
import { kitAssets } from "../../frontend/src/worldBuilder/mapKit/catalog.ts";
import { transportAssets, modelSolid } from "../../frontend/src/worldBuilder/models/modelCatalog.ts";
import { measuredPiece } from "../../frontend/src/worldBuilder/generation/transport.ts";
import { railObjects, railParent } from "../../frontend/src/worldBuilder/fences/railRuns.ts";
import { fenceTransforms } from "../../frontend/src/worldBuilder/fences/fenceTransforms.ts";
import { isFence } from "../../frontend/src/worldBuilder/fences/catalog.ts";
import { geographicTreeDefinition } from "../../frontend/src/worldBuilder/generation/geographicTrees.ts";
import { treeTiles, treeSources } from "../../frontend/src/worldBuilder/scene/geographicTreeLod.ts";
import lake from "../../avenlab-server/src/assets/blocks/lake_aster_colliders.json" with {type:"json"};
import city from "../../avenlab-server/src/assets/blocks/american_three_cities_colliders.json" with {type:"json"};
import scenery from "../../frontend/src/worldBuilder/props/stagingScenery.json" with {type:"json"};
import models from "../../frontend/scripts/staging-world-models.json" with {type:"json"};

// FenceInstances batches by shape and retains each transform even when hidden
// for damage. Count one 4x4 float matrix per entry, excluding renderer overhead.
export function railCost(objects) {
  const ids = new Set(), parents = new Set(), batches = new Map();
  let collisionBoxes = 0, passThrough = 0;
  for (const panel of railObjects(objects).filter(o => isFence(o.piece))) {
    if (ids.has(panel.id)) throw Error("Duplicate rail identity: " + panel.id);
    ids.add(panel.id);
    parents.add(railParent(panel.id));
    const boxes = panel.solid ? panel.parts.filter(p => p.solid !== false && p.shape === "box").length : 0;
    collisionBoxes += boxes;
    if (!boxes) passThrough++;
    const transforms = fenceTransforms(panel);
    if (transforms.some(m => !m.elements.every(Number.isFinite))) throw Error("Invalid rail transform");
    batches.set(panel.piece, (batches.get(panel.piece) ?? 0) + transforms.length);
  }
  const instances = [...batches.values()].reduce((a,b) => a+b, 0);
  return { parents: parents.size, panels: ids.size, collisionBoxes, passThrough,
    instances, matrixBytes: instances * 16 * Float32Array.BYTES_PER_ELEMENT, byShape: Object.fromEntries(batches) };
}

// Test local-space catalog faces at the expected deck height. A second road
// directly above or below must never mask missing pavement.
function supports([x,y,z], [a,b,c]) {
  const ux=b[0]-a[0], uz=b[2]-a[2], vx=c[0]-a[0], vz=c[2]-a[2];
  const det=ux*vz-uz*vx;
  if (Math.abs(det)<1e-10) return false;
  const u=((x-a[0])*vz-(z-a[2])*vx)/det, v=(uz*(a[0]-x)+ux*(z-a[2]))/det;
  return Math.min(u,v,1-u-v)>=-1e-6 && Math.abs(a[1]+u*(b[1]-a[1])+v*(c[1]-a[1])-y)<=.02;
}

export function tunnelCost(assets) {
  let samples=0, paths=0, triangles=0, drivable=0;
  const gaps=[], passThrough=[];
  for (const asset of assets) {
    const item=measuredPiece(asset.id,asset.id,[0,0,0]);
    const active=asset.colliders.filter(part=>item.solid && modelSolid(part.role,item.model));
    triangles+=active.reduce((n,part)=>n+part.indices.length,0);
    if (!active.some(p=>p.indices.length)) passThrough.push(asset.id);
    if (!asset.paths?.length) continue;
    drivable++;
    const floor=active.filter(p=>p.role==="floor").flatMap(p=>p.indices.map(face=>face.map(i=>p.vertices[i])));
    for (const [path,{points,width}] of asset.paths.entries()) {
      paths++;
      if (!(width>0 && Number.isFinite(width)) || points.length<2) throw Error("Invalid tunnel path: "+asset.id);
      for (let i=1;i<points.length;i++) {
        const a=points[i-1], b=points[i], dx=b[0]-a[0], dz=b[2]-a[2], length=Math.hypot(dx,dz);
        if (!(length>0 && Number.isFinite(length))) throw Error("Invalid tunnel span: "+asset.id);
        for (const t of [.1,.5,.9]) for (const offset of [-width/4,0,width/4]) {
          const point=[a[0]+t*dx+offset*dz/length,a[1]+t*(b[1]-a[1]),a[2]+t*dz-offset*dx/length];
          samples++;
          if (!floor.some(face=>supports(point,face))) gaps.push({id:asset.id,path,span:i-1,t,offset,point});
        }
      }
    }
  }
  return {pieces:assets.length,drivable,paths,triangles,passThrough,samples,gaps};
}

export function indexInventory(catalog) {
  const byURL=new Map(), sizes=new Map();
  for (const row of catalog) {
    if (!row.url || byURL.has(row.url) || !/^[a-f0-9]{64}$/.test(row.sha256) ||
        !Number.isSafeInteger(row.size) || row.size<1 ||
        (sizes.has(row.sha256) && sizes.get(row.sha256)!==row.size)) throw Error("Invalid asset inventory");
    byURL.set(row.url,row);
    sizes.set(row.sha256,row.size);
  }
  return {byURL, sizes};
}

export function sceneryCost(items, catalog) {
  const {byURL, sizes}=indexInventory(catalog);
  const referenced=new Set(), missing=[], passThrough=[];
  let references=0, trees=0, noReduced=0;
  for (const item of items) {
    if (!item.parts.some(p=>p.solid!==false)) passThrough.push(item.id);
    if (!item.urls.length) missing.push({id:item.id,slot:null});
    for (const [slot,url] of item.urls.entries()) {
      references++;
      const row=byURL.get(url);
      if (!row) missing.push({id:item.id,slot});
      else referenced.add(row.sha256);
    }
    if (item.kind==="tree") {
      trees++;
      if (!treeSources(item,url=>byURL.has(url)).coarse.length) noReduced++;
    }
  }
  return {pieces:items.length,trees,noReduced,passThrough,references,missing,
    distinctFiles:referenced.size,declaredBytes:[...referenced].reduce((n,key)=>n+sizes.get(key),0)};
}

// All eligible placements at one coarse tier. Keep shared file residency
// independent of species/tile batches and of per-placement collision masks.
export function placementCost(objects, catalog) {
  const stands=new Map(), unique=new Map(), unresolved=new Set();
  let trees=0, nonSolidTrees=0, props=0;
  const nonSolidProps=[];
  const propIds=new Set(scenery.filter(s=>s.kind==="prop").map(s=>s.id));
  const files=new Map(catalog.map(r=>[r.url,r]));
  for (const o of objects) {
    const solid=o.solid && o.parts.some(p=>p.solid!==false);
    if (propIds.has(o.piece)) {
      props++;
      if (!solid) nonSolidProps.push({id:o.id, piece:o.piece});
    }
    const tree=geographicTreeDefinition(o);
    if (!tree) continue;
    trees++;
    if (!solid) nonSolidTrees++;
    if (!stands.has(tree)) stands.set(tree,[]);
    stands.get(tree).push(o);
  }
  let speciesTiles=0;
  for (const [definition,items] of stands) {
    speciesTiles+=treeTiles(items).size;
    const [url]=treeSources(definition,u=>files.has(u)).coarse;
    if (!url) unresolved.add(definition.id);
    else {
      const row=files.get(url);
      unique.set(row.sha256,row.size);
    }
  }
  return {trees,nonSolidTrees,props,nonSolidProps,species:stands.size,speciesTiles,
    coarseFiles:unique.size,coarseBytes:[...unique.values()].reduce((a,b)=>a+b,0),
    noCatalogCoarse:[...unresolved],rails:railCost(objects),portable:portableCanopyCost(stands,files)};
}

// The renderer selects candidates before loading them. A failed fetch can
// exhaust a short list even when preflight exclusion would select a backup.
export function treeOutages(items, catalog) {
  const files = new Map(catalog.map(row => [row.url, row]));
  const result = [];
  for (const tree of items.filter(o => o.kind === "tree")) {
    const available = url => files.has(url);
    const baseline = treeSources(tree, available);
    const tiers = ({close, middle, coarse}) => ({
      close, middle: [...middle, ...coarse], coarse
    });
    const initial = tiers(baseline);
    const [original, ...reduced] = tree.urls;
    for (const [slot, failed] of tree.urls.entries()) {
      if (!available(failed)) continue; // Already reported by sceneryCost.
      const after = tiers(treeSources(tree, url => url !== failed && available(url)));
      for (const [tier, candidates] of Object.entries(initial)) {
        if (candidates[0] !== failed) continue;
        const late = candidates.find(url => url !== failed);
        const early = after[tier][0];
        const describe = url => {
          if (!url) return null;
          if (tier !== "close" && (url === original || !reduced.includes(url)))
            throw Error("Unexpected full-detail fallback: " + tree.id);
          return {slot:tree.urls.indexOf(url), bytes:files.get(url).size};
        };
        result.push({id:tree.id, tier, slot, bytes:files.get(failed).size,
          preflight:describe(early), loadFailure:describe(late)});
      }
    }
  }
  return result;
}

export function auditEnvironment() {
  const structures=transportAssets.map(a=>measuredPiece(a.id,a.id,[0,0,0]));
  const highways=kitAssets.filter(a=>a.id.startsWith("highway_")).map(a=>
    addPiece(emptyLayout("coastal_district"),"kit-"+a.id,[0,0,0]).objects[0]);
  const rails=railCost([...structures,...highways]);
  const tunnels=tunnelCost(transportAssets.filter(a=>a.category==="tunnels"));
  const groups=Object.fromEntries(Object.entries(Object.groupBy(scenery,o=>o.kind))
    .map(([kind,items])=>[kind,sceneryCost(items,models)]));
  const maps=Object.fromEntries([lake,city].map(map=>[map.map_id,placementCost(map.authored_layout.objects,models)]));
  return {rails,tunnels,groups,maps,outages:treeOutages(scenery,models)};
}

if (process.argv[1] && resolve(process.argv[1])===fileURLToPath(import.meta.url)) {
  const report=auditEnvironment();
  console.log(JSON.stringify(report,null,2));
  if (!report.tunnels.samples || report.tunnels.gaps.length || !report.rails.instances || report.rails.passThrough ||
      Object.values(report.groups).some(g=>g.missing.length)) process.exitCode=1;
}
