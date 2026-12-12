/**
 * Deterministically split an existing authored world into independently loadable
 * sector files. This is an OFFLINE build artifact, NOT a runtime streaming loader.
 * Keep the authoritative source maps intact until Rust and client streaming support
 * the sector manifest and preserve player positions.
 *
 * Usage: node scripts/prepare-unified-world-sectors.mjs --out /tmp/avensky-sectors
 *        node scripts/prepare-unified-world-sectors.mjs --check
 *        node scripts/prepare-unified-world-sectors.mjs --verify /tmp/avensky-sectors
 */
import {confirmedResume} from "../frontend/src/game/preview/worldGarageResume.ts";
import {isDeepStrictEqual} from "node:util";
import {createHash} from "node:crypto";
import {readFileSync, writeFileSync, mkdirSync} from "node:fs";
import {resolve, dirname, join} from "node:path";
import {fileURLToPath} from "node:url";

const root=resolve(dirname(fileURLToPath(import.meta.url)),"..");
const source=join(root,"avenlab-server/src/assets/blocks");
const catalog=join(root,"frontend/src/store/selection/generated/maps.json");
const migration=join(root,"frontend/src/worldBuilder/generation/unifiedWorldMigration.json");
const activeMap="binational_practice";
const cellSize=512;
const coords=point=>Array.isArray(point)&&point.length===3&&point.every(Number.isFinite);
const sectorKey=(x,z)=>"s_"+x+"_"+z;


/** An object is stored exactly once but indexed by every sector overlapping its
 * horizontal axis-aligned footprint. Neighbour loading must use coverage keys,
 * rather than assuming a large water tile belongs only to its home cell.
 */
export function partitionWorldObjects(objects, {mapId=activeMap,cell=cellSize}={}) {
  if (!/^[a-z0-9_-]+$/.test(mapId) || !Number.isSafeInteger(cell) || cell<32)
    throw Error("Invalid streamed-world sector definition");
  const sectors=new Map(), coverage=new Map(), assignedIds=new Set();
  for(const object of objects){
    if(!object || typeof object.id!=="string" || !object.id ||
       !coords(object.position) || !coords(object.size) || object.size.some(v=>v<=0))
      throw Error("Invalid authored object id or transform");
    if(assignedIds.has(object.id))throw Error("Duplicate authored id: "+object.id);
    assignedIds.add(object.id);
    const x=Math.floor(object.position[0]/cell),z=Math.floor(object.position[2]/cell);
    const key=sectorKey(x,z);
    let sector=sectors.get(key);
    if(!sector){sector={id:key,x,z,objects:[]};sectors.set(key,sector)}
    sector.objects.push(object); // no mutation of object data or IDs
    if(!Number.isFinite(object.yaw)) throw Error("Invalid authored yaw");
    const angle=object.yaw*Math.PI/180, c=Math.abs(Math.cos(angle)), s=Math.abs(Math.sin(angle));
    const width=(object.size[0]*c+object.size[2]*s)/2,depth=(object.size[0]*s+object.size[2]*c)/2;
    const loX=Math.floor((object.position[0]-width)/cell),hiX=Math.floor((object.position[0]+width)/cell);
    const loZ=Math.floor((object.position[2]-depth)/cell),hiZ=Math.floor((object.position[2]+depth)/cell);
    if (![loX,hiX,loZ,hiZ].every(Number.isSafeInteger) || (hiX-loX+1)*(hiZ-loZ+1)>65536)
      throw Error("Invalid authored coverage");
    for(let a=loX;a<=hiX;a++)for(let b=loZ;b<=hiZ;b++){
      const overlap=sectorKey(a,b);
      const ids=coverage.get(overlap)??new Set();
      ids.add(key);coverage.set(overlap,ids);
    }
  }
  const entries=[...sectors.values()].sort((a,b)=>a.x-b.x||a.z-b.z);
  for(const entry of entries)entry.objects.sort((a,b)=>a.id.localeCompare(b.id));
  const index=[...coverage].sort(([a],[b])=>a.localeCompare(b))
    .map(([id,owners])=>({id,load_sectors:[...owners].sort()}));
  return {map_id:mapId,cell_m:cell,sectors:entries,coverage:index,object_count:assignedIds.size};
}

export function verifySectorPackage(sourceObjects,packageData) {
  const original=new Map(sourceObjects.map(o=>[o.id,JSON.stringify(o)]));
  if(original.size!==sourceObjects.length)throw Error("Duplicate IDs in source");
  const received=new Map();
  for(const sector of packageData.sectors)for(const item of sector.objects){
    if(received.has(item.id))throw Error("Duplicate object in multiple sectors: "+item.id);
    received.set(item.id,JSON.stringify(item));
  }
  if(received.size!==original.size || packageData.object_count!==original.size)
    throw Error("Sector roundtrip lost objects");
  for(const [id,value] of original)if(received.get(id)!==value)
    throw Error("Sector roundtrip changed authored object "+id);
  const owners=new Set(packageData.sectors.map(s=>s.id));
  for(const cell of packageData.coverage)
    for(const owner of cell.load_sectors)if(!owners.has(owner))
      throw Error("Sector coverage references missing owner "+owner);
  // A valid owner ID alone cannot prove an overlapping bridge is requested
  // before a driver crosses into the next cell. Rebuild the complete index.
  const expected=partitionWorldObjects(sourceObjects,{mapId:packageData.map_id,cell:packageData.cell_m});
  if(!isDeepStrictEqual(expected.coverage,packageData.coverage))
    throw Error("Sector coverage differs from authored footprints");
  if(!isDeepStrictEqual(expected.sectors,packageData.sectors))
    throw Error("Sector ownership differs from authored positions");
  return true;
}

/** Rehydrate all authored data in the exact original object order; intended
 * for offline integration tests, not a browser import or a runtime fast path. */
export function restoreOriginalWorld(manifest,sectorDocuments) {
  const order=manifest.original_object_order;
  if(!Array.isArray(order)||order.length!==manifest.source_object_count||new Set(order).size!==order.length)
    throw Error("Invalid or duplicate original object order");
  const byId=new Map();
  for(const section of sectorDocuments){
    for(const item of section.objects){
      if(byId.has(item.id))throw Error("Duplicated stored sector object "+item.id);
      byId.set(item.id,item);
    }
  }
  const objects=order.map(id=>{
    const item=byId.get(id);
    if(!item)throw Error("Missing streamed-sector object "+id);
    return item;
  });
  if(objects.length!==byId.size)throw Error("Extra streamed-sector objects");
  return {...manifest.world_header,authored_layout:{...manifest.layout_header,objects}};
}

export function inventoryInstalledMaps(names,read) {
  return names.map(({id,name})=>{
    try{
      const text=read(id),doc=JSON.parse(text),layout=doc.authored_layout;
      return {map_id:id,name,source_file:"avenlab-server/src/assets/blocks/"+id+"_colliders.json",
        source_bytes:Buffer.byteLength(text),object_count:layout?.objects?.length??0,
        alignment:id===activeMap?"authoritative_regional_frame":"needs_verified_transform",
        migration_state:id===activeMap?"sector_exported":"archive_source_only",
        source_map_id:doc.map_id};
    }catch(e){
      return {map_id:id,name,migration_state:"source_unavailable",
        reason:e?.code==="ENOENT"?"not_in_installed_block_sources":"invalid_source_document"};
    }
  });
}

function preparePackage({out,check=false}={}){
  const installed=JSON.parse(readFileSync(catalog,"utf8"));
  const migrationPlan=JSON.parse(readFileSync(migration,"utf8"));
  const current=readFileSync(join(source,activeMap+"_colliders.json"),"utf8");
  const document=JSON.parse(current);
  const layout=document.authored_layout;
  if(document.map_id!==activeMap||!layout||!Array.isArray(layout.objects)||
      layout.map_id!==activeMap||layout.base!=="replace"||layout.repeat!==false)
    throw Error("Single-world source is not an independent regional authored layout");
  const sectors=partitionWorldObjects(layout.objects,{mapId:activeMap});
  verifySectorPackage(layout.objects,sectors);
  const mapSources=inventoryInstalledMaps(installed,id=>readFileSync(join(source,id+"_colliders.json"),"utf8"));
  // Preserve the complete map header and authored layout metadata. Sorting
  // sector files for stable builds must never change source draw/collider order.
  const {authored_layout: originalLayout, ...worldHeader}=document;
  const {objects: originalObjects, ...layoutHeader}=originalLayout;
  const metadata={
    format:"avensky-unified-sectors-v1",runtime_ready:false,
    world_header:worldHeader,layout_header:layoutHeader,
    original_object_order:originalObjects.map(object=>object.id),
    note:"Offline build preparation only; no multiplayer loader or map merging is installed.",
    world_map:activeMap,source_map_sha256:createHash("sha256").update(current).digest("hex"),source_object_count:sectors.object_count,
    cell_m:sectors.cell_m,sector_count:sectors.sectors.length,
    sectors:sectors.sectors.map(s=>({id:s.id,file:"sectors/"+s.id+".json",
      object_count:s.objects.length,bounds_m:[s.x*sectors.cell_m,s.z*sectors.cell_m,(s.x+1)*sectors.cell_m,(s.z+1)*sectors.cell_m]})),
    coverage:sectors.coverage,
    sources:mapSources,migration_plan_world:migrationPlan.target_world.id,
    queued_map_ids:mapSources.filter(s=>s.migration_state==="archive_source_only").map(s=>s.map_id)
  };
  for(const s of sectors.sectors){
    const encoded=JSON.stringify({format:"avensky-unified-sector-v1",map_id:activeMap,id:s.id,objects:s.objects})+"\n";
    if(Buffer.byteLength(encoded)>1024*1024 || s.objects.length>2048)
      throw Error("Sector exceeds safe package limit "+s.id);
    if(!check){
      const dest=join(out,"sectors",s.id+".json");
      mkdirSync(dirname(dest),{recursive:true});writeFileSync(dest,encoded);
    }
  }
  if(!check){
    if(!out)throw Error("--out PATH is required for writing");
    mkdirSync(out,{recursive:true});
    writeFileSync(join(out,"manifest.json"),JSON.stringify(metadata,null,2)+"\n");
  }
  return {metadata,document,sectors};
}

export function buildUnifiedSectorPackage(options) {
  return preparePackage(options).metadata;
}

/** Read back an export against the checked-out source revision. Never follow
 * paths supplied by a stored manifest or write to the archive during verification. */
function openArchive(directory) {
  const {metadata:expected,document:sourceMap,sectors}=preparePackage({check:true});
  const read=file=>JSON.parse(readFileSync(join(directory,file),"utf8"));
  const manifest=read("manifest.json");
  if(!isDeepStrictEqual(manifest,expected))
    throw Error("Stored manifest differs from the current source inventory");
  const owners=sectors.sectors;
  const entries=new Map(expected.sectors.map((entry,i)=>[entry.id,{entry,owner:owners[i]}]));
  function readSector(id) {
    const {entry,owner}=entries.get(id);
    const data=read(entry.file);
    if(data?.format!=="avensky-unified-sector-v1" || data.map_id!==expected.world_map ||
        data.id!==entry.id || !Array.isArray(data.objects) || data.objects.length!==entry.object_count)
      throw Error("Invalid stored sector identity or count "+entry.id);
    // Reordering by original ID during full restoration can hide swapped owners.
    if(data.objects.some((object,i)=>object?.id!==owner.objects[i].id))
      throw Error("Incorrect stored sector ownership or order "+id);
    if(!isDeepStrictEqual(data.objects,owner.objects))
      throw Error("Restored world differs from the current source in "+id);
    return data;
  }
  return {manifest,sourceMap,readSector};
}

export function verifySavedSectorPackage(directory) {
  const {manifest,sourceMap,readSector}=openArchive(directory);
  const documents=manifest.sectors.map(entry=>readSector(entry.id));
  const restored=restoreOriginalWorld(manifest,documents);
  if(!isDeepStrictEqual(restored,sourceMap))
    throw Error("Restored world differs from the current source");
  return manifest;
}

/** Offline migration rehearsal. Keep one independent window per reader.
 * Pin the source revision at open and validate each newly loaded owner
 * before evicting any part of the previous window. */
export function openSectorReader(directory) {
  const {manifest,sourceMap,readSector}=openArchive(directory);
  const bays=new Map(sourceMap.authored_layout.objects
    .filter(o=>o.piece==="parking-bay" && o.solid===false && Number.isFinite(o.yaw) &&
      o.size[0]>=2 && o.size[0]<=4 && o.size[2]>=4 && o.size[2]<=8)
    .map(o=>[o.id,o]));
  const cells=new Map(manifest.coverage.map(c=>[c.id,c.load_sectors]));
  const order=new Map(manifest.original_object_order.map((id,i)=>[id,i]));
  let resident=new Map(), current=null;
  const snapshot=()=>structuredClone(current);
  function load(cell,requiredBay=null) {
    const required=cells.get(cell);
    if(!required) throw Error("No sector coverage for "+cell);
    const next=new Map();
    for(const id of required) next.set(id,resident.get(id)??readSector(id).objects);
    const objects=[...next.values()].flat().sort((a,b)=>order.get(a.id)-order.get(b.id));
    if(requiredBay && !objects.some(o=>o.id===requiredBay))
      throw Error("Missing parking bay in resumed sector");
    current={cell,world_map:manifest.world_map,source_map_sha256:manifest.source_map_sha256,
      owners:required,objects};
    resident=next;
    return snapshot();
  }
  // Offline lookup only. The server provides a character checkpoint and
  // current room. The migration caller pins the export digest separately
  // because the checkpoint revision is not a map content hash.
  function resume(checkpoint,{worldId,mapId,sourceSha256,bayId}) {
    if(mapId!==manifest.world_map || sourceSha256!==manifest.source_map_sha256)
      throw Error("Resume archive mismatch");
    const saved=confirmedResume(checkpoint,worldId,mapId);
    if(!saved) throw Error("Invalid checkpoint for this world");
    const [x,,z]=saved.position;
    const cell=sectorKey(Math.floor(x/manifest.cell_m),Math.floor(z/manifest.cell_m));
    if(saved.kind!=="parking") return load(cell);
    // The account reservation comes from the server independently of the
    // career checkpoint. This offline export uses a zero-origin fixed grid.
    // checked_parking_pose centers the car with the bay yaw, even on reverse
    // entries. Its Y includes vehicle-specific suspension and stays server-owned.
    const bay=bays.get(bayId);
    if(!bay || sourceMap.layout?.kind!=="fixed_grid" || !isDeepStrictEqual(sourceMap.layout.origin,[0,0]))
      throw Error("Missing parking reservation or unsupported grid");
    const angle=saved.yaw-bay.yaw*Math.PI/180;
    if(Math.fround(x)!==Math.fround(bay.position[0]) ||
        Math.fround(z)!==Math.fround(bay.position[2]) ||
        Math.abs(saved.yaw)>Math.PI+1e-6 ||
        Math.abs(Math.atan2(Math.sin(angle),Math.cos(angle)))>1e-6)
      throw Error("Missing or stale parking reservation for this checkpoint");
    return load(cell,bayId);
  }
  return {load,snapshot,resume};
}

if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  try{
    const [mode,directory,...extra]=process.argv.slice(2);
    const check=mode==="--check",verify=mode==="--verify";
    if(extra.length || (check ? directory!==undefined : (!directory || (!verify && mode!=="--out"))))
      throw Error("Use --out /path, --verify /path or --check");
    const data=verify?verifySavedSectorPackage(resolve(directory)):
      buildUnifiedSectorPackage({out:directory&&resolve(directory),check});
    console.log(JSON.stringify({world:data.world_map,source_objects:data.source_object_count,
      sectors:data.sector_count,legacy_sources:data.sources.length,pending_alignment:data.queued_map_ids.length,
      runtime_ready:data.runtime_ready},null,2));
  }catch(e){console.error(e.message);process.exitCode=1}
}
