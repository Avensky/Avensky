// Import only authored geometry and route records from the reviewed district.
// No model payload, texture, executable bundle, solver or private asset is copied.
import fs from 'node:fs';
import {createHash} from 'node:crypto';

const input=process.argv.slice(2).find(arg=>!arg.startsWith('--'));
if(!input)throw Error('Pass the reviewed South Bay region JSON path');
const bytes=fs.readFileSync(input),region=JSON.parse(bytes),sha256=createHash('sha256').update(bytes).digest('hex');
if(sha256!=='ea4cb147d4656c3402e298b2c4a4a754f2e1aa85df52066b2a2928d716ea9a0a')
  throw Error('Use the accepted green corridor revision or explicitly review a new source digest');
const pick=(value,keys)=>Object.fromEntries(keys.filter(key=>value[key]!==undefined).map(key=>[key,value[key]]));
const data={version:1,source:{sha256,kind:'authored-reviewed-road-data',
  note:'Public authored geometry in the existing compressed binational frame. Purchased models and private solver sources are excluded.'},
  frame:region.frame,bounds:region.bounds,
  roads:region.roads.map(road=>({...pick(road,['id','name','kind','points','width','lanes','oneWay','from','to','speed','length','corridor','direction','interchange','movement']),
    rows:road.rows.map(r=>[r.x,r.y,r.z,r.nx,r.nz,r.s,r.halfLeft,r.halfRight])})),
  nodes:region.nodes,edges:region.edges,connections:region.connections,aprons:region.aprons,
  landmarks:region.landmarks.map(site=>pick(site,['id','name','position','footprint','height','kind','entranceId','localBounds','footprintCenterOffset'])),
  routes:region.routes.map(route=>pick(route,['id','label','from','to','roadIds','edgeIds','steps','length'])),
  joinZones:region.joinZones,physicalJoinGroups:region.physicalJoinGroups,
  supports:region.supports,earthworks:region.earthworks,
  terrain:{columns:region.terrain.columns,rows:region.terrain.rows,bounds:region.bounds,
    heights:region.terrain.points.map(p=>p[1]),color:region.terrain.color},
  landscape:pick(region.landscape,['id','seed','features','protectedAreas','authorship'])};
const output=new URL('../frontend/src/worldBuilder/generation/southBayCorridors.json',import.meta.url),text=JSON.stringify(data)+'\n';
if(process.argv.includes('--check')){
  if(fs.readFileSync(output,'utf8')!==text)throw Error('Rebuild the public South Bay source');
}else fs.writeFileSync(output,text);
console.log(JSON.stringify({roads:data.roads.length,edges:data.edges.length,connections:data.connections.length,sourceSha256:sha256,bytes:Buffer.byteLength(text)}));
