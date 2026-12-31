#!/usr/bin/env node
/** Offline geographic contract. It never edits an installed world or approves a data refresh. */
import {createHash} from 'node:crypto';
import {readFileSync, writeFileSync} from 'node:fs';
import {resolve, dirname} from 'node:path';
import {pathToFileURL} from 'node:url';

export const DEFAULT_FRAME = Object.freeze({
  id:'sd-baja-geographic-v1', origin:[-117.163,32.716],
  bounds:[-117.43,31.795,-116.475,33.255], horizontalScale:0.125, verticalScale:0.28,
});
const finite = Number.isFinite;
const has = value => value !== undefined && value !== null && value !== '';
const key = (namespace, id) => `${encodeURIComponent(namespace)}:${encodeURIComponent(String(id))}`;
const clone = value => structuredClone(value);
function insist(condition, message) { if (!condition) throw Error(message); }
function canonical(value) {
  if (Array.isArray(value)) return value.map(canonical);
  if (value && typeof value==='object') return Object.fromEntries(Object.keys(value).sort().map(k=>[k,canonical(value[k])]));
  insist(value!==undefined && !(typeof value==='number' && !finite(value)), 'Non-JSON value in contract');
  return value;
}
export const digest = value => createHash('sha256').update(JSON.stringify(canonical(value))).digest('hex');
const bytesDigest = value => createHash('sha256').update(value).digest('hex');
const coordinate = p => Array.isArray(p) && p.length===2 && p.every(finite) && Math.abs(p[0])<=180 && Math.abs(p[1])<90;
function line(points) {
  insist(Array.isArray(points) && points.length>=2 && points.every(coordinate), 'Expected an unrounded WGS84 [longitude,latitude] line');
  insist(points.some(p=>p[0]!==points[0][0] || p[1]!==points[0][1]), 'Zero-length source line');
}
export function project(point, frame=DEFAULT_FRAME) {
  insist(coordinate(point) && coordinate(frame.origin) && finite(frame.horizontalScale) && frame.horizontalScale>0 && finite(frame.verticalScale) && frame.verticalScale>0, 'Invalid geographic frame');
  // Same tangent-plane approximation and constants as geographicFrame.ts. No recentering or smoothing.
  return [(point[0]-frame.origin[0])*111320*Math.cos(frame.origin[1]*Math.PI/180)*frame.horizontalScale,
    (frame.origin[1]-point[1])*110574*frame.horizontalScale];
}
const prop = (p,...keys) => keys.map(k=>p[k]).find(has);
function level(value) { return has(value) && finite(Number(value)) ? Number(value) : null; }
function sourceContract(source) {
  insist(source && typeof source.id==='string' && source.id && typeof source.url==='string' && source.url.startsWith('https://'), 'Provide a named source and HTTPS provenance URL');
  insist(/^[a-f0-9]{64}$/.test(source.sha256??''), 'Provide SHA-256 of the actual input file');
  insist(/^\d{4}-\d{2}-\d{2}$/.test(source.retrieved_on??''), 'Provide actual retrieval date');
  insist(source.crs==='EPSG:4326' && source.coordinate_order==='longitude,latitude', 'Reproject source to EPSG:4326 longitude,latitude before intake');
  return clone(source);
}

/** Native SanGIS GeoJSON fields or explicitly normalized equivalent fields. Unknowns stay unknown. */
export function normalizeGeoJSON(geojson, source, {mode='road'}={}) {
  source=sourceContract(source);
  insist(['road','rail'].includes(mode), 'Expected road or rail infrastructure');
  insist(geojson?.type==='FeatureCollection' && Array.isArray(geojson.features), 'Expected FeatureCollection');
  const declared=geojson.crs?.properties?.name;
  insist(!declared || /(?:EPSG(?::|::)4326|CRS84)$/.test(declared), 'GeoJSON CRS contradicts WGS84 input');
  const edges=[], gaps=[], ids=new Set();
  for (const [index,feature] of geojson.features.entries()) {
    const p=feature.properties??{}, geometry=feature.geometry;
    const rawId=prop(p,'roadsegid','ROADSEGID','globalid','GLOBALID','source_feature_id')??feature.id;
    insist(has(rawId), `Feature ${index} has no stable source ID`);
    insist(geometry && ['LineString','MultiLineString'].includes(geometry.type), `Unsupported geometry for ${rawId}; do not drop source features silently`);
    const parts=geometry.type==='LineString'?[geometry.coordinates]:geometry.coordinates;
    insist(Array.isArray(parts) && parts.length, `Empty geometry for ${rawId}`);
    for (const [part,coordinates] of parts.entries()) {
      line(coordinates);
      const id=key(source.id,rawId)+(parts.length>1?`:part:${part}`:'');
      insist(!ids.has(id), `Duplicate source edge ${id}`); ids.add(id);
      const status=String(prop(p,'segstat','SEGSTAT','physical_status')??'unknown');
      const direction=String(prop(p,'oneway','ONEWAY','direction')??'unknown');
      const klass=Number(prop(p,'segclass','SEGCLASS'));
      const from=prop(p,'fnode','FNODE','from_node'), to=prop(p,'tnode','TNODE','to_node');
      const edge={id, source_id:source.id, source_feature_id:String(rawId), part,
        source_file_sha256:source.sha256, mode, name:String(prop(p,'rd20name','RD20NAME','name')??''),
        kind:mode==='rail'?'rail':[1,2].includes(klass)?'highway':[8,9].includes(klass)?'ramp':
          ['highway','ramp','street'].includes(p.kind)?p.kind:'street',
        physical_status:status, constructed:mode==='rail'?null:['C','M','constructed','maintained'].includes(status),
        direction:['F','T','B'].includes(direction)?direction:null,
        from_node:parts.length===1 && has(from)?key(source.id,from):null,
        to_node:parts.length===1 && has(to)?key(source.id,to):null,
        from_level:parts.length===1?level(prop(p,'f_level','F_LEVEL','from_level')):null,
        to_level:parts.length===1?level(prop(p,'t_level','T_LEVEL','to_level')):null,
        coordinates:clone(coordinates), vertical_profile:null};
      edge.geometry_sha256=digest(edge.coordinates);
      edges.push(edge);
      if(parts.length>1)gaps.push({code:'multipart_topology_unresolved',edge_id:id});
      if(mode==='road' && !edge.constructed)gaps.push({code:'road_construction_status_unverified',edge_id:id,status});
      if(!edge.from_node || !edge.to_node || edge.from_level===null || edge.to_level===null || !edge.direction)
        gaps.push({code:'topology_or_level_unverified',edge_id:id});
    }
  }
  return {schema_version:1,kind:'normalized-transport',source,edges,gaps};
}

export function patternDigest(pattern) {
  return digest({id:pattern.id,source_feed_sha256:pattern.source_feed_sha256,mode:pattern.mode,
    direction_id:pattern.direction_id,coordinates:pattern.coordinates,stop_ids:pattern.stop_ids});
}
function traversalEnds(edge, direction) {
  if(direction==='forward')return [[edge.from_node,edge.from_level],[edge.to_node,edge.to_level]];
  if(direction==='reverse')return [[edge.to_node,edge.to_level],[edge.from_node,edge.from_level]];
  throw Error('Traversal needs forward or reverse direction');
}
function pointDistance(p,a,b) {
  const dx=b[0]-a[0],dy=b[1]-a[1],n=dx*dx+dy*dy;
  const t=n?Math.max(0,Math.min(1,((p[0]-a[0])*dx+(p[1]-a[1])*dy)/n)):0;
  return Math.hypot(p[0]-a[0]-t*dx,p[1]-a[1]-t*dy);
}
function distanceToLines(point,lines) {
  let best=Infinity;
  for(const points of lines)for(let i=1;i<points.length;i++)best=Math.min(best,pointDistance(point,points[i-1],points[i]));
  return best;
}
function sampleLine(points,step) {
  const output=[points[0]];
  for(let i=1;i<points.length;i++) {
    const a=points[i-1],b=points[i],count=Math.max(1,Math.ceil(Math.hypot(b[0]-a[0],b[1]-a[1])/step));
    insist(output.length+count<=2000000,'Pattern exceeds bounded review sample budget');
    for(let j=1;j<=count;j++)output.push([a[0]+(b[0]-a[0])*j/count,a[1]+(b[1]-a[1])*j/count]);
  }
  return output;
}
function segmentsOf(points) {
  let station=0;
  return points.slice(1).flatMap((b,i)=>{
    const a=points[i],length=Math.hypot(b[0]-a[0],b[1]-a[1]);
    if(!length)return [];
    const segment={a,b,start:station,length};station+=length;return [segment];
  });
}
function stationedSamples(points,step) {
  const output=[{point:points[0],station:0}];
  for(const segment of segmentsOf(points)) {
    const count=Math.max(1,Math.ceil(segment.length/step));
    insist(output.length+count<=2000000,'Traversal exceeds bounded review sample budget');
    for(let j=1;j<=count;j++)output.push({station:segment.start+segment.length*j/count,
      point:[segment.a[0]+(segment.b[0]-segment.a[0])*j/count,segment.a[1]+(segment.b[1]-segment.a[1])*j/count]});
  }
  return output;
}
function orderedStations(samples,segments) {
  let previous=-Infinity;
  const stations=[];
  for(const p of samples) {
    const hits=segments.map(s=>{
      const dx=s.b[0]-s.a[0],dz=s.b[1]-s.a[1];
      const t=Math.max(0,Math.min(1,((p[0]-s.a[0])*dx+(p[1]-s.a[1])*dz)/(s.length*s.length)));
      return {distance:Math.hypot(p[0]-s.a[0]-t*dx,p[1]-s.a[1]-t*dz),station:s.start+t*s.length};
    });
    const nearest=hits.reduce((n,h)=>Math.min(n,h.distance),Infinity);
    if(nearest>40)return {ok:false,reason:'outside_corridor'};
    // Equal-distance loop candidates stay in path order. Never pick a farther parallel segment just to pass.
    const eligible=hits.filter(h=>h.distance<=nearest+1e-6 && h.station>=previous-0.5).sort((a,b)=>a.station-b.station);
    if(!eligible.length)return {ok:false,reason:'backtracking_or_wrong_direction'};
    previous=Math.max(previous,eligible[0].station);stations.push(previous);
  }
  return {ok:true,stations};
}
/** Explicit review plus graph and geometry checks; a nearest-line snap alone never protects a road. */
function reviewMatch(pattern,match,edges,frame) {
  const reasons=[];
  if(!match || match.status!=='reviewed')return ['match_not_reviewed'];
  if(match.pattern_sha256!==patternDigest(pattern))reasons.push('stale_pattern_review');
  const e=match.evidence??{};
  if(!e.reference || !/^\d{4}-\d{2}-\d{2}$/.test(e.reviewed_on??'') || e.topology_verified!==true || e.geometry_verified!==true)
    reasons.push('review_evidence_incomplete');
  if(!Array.isArray(match.traversals) || !match.traversals.length)return [...reasons,'empty_traversal'];
  let prior=null;
  const lines=[], path=[], spans=[];
  let pathLength=0;
  for(const traversal of match.traversals) {
    const edge=edges.get(traversal.edge_id);
    if(!edge){reasons.push('unknown_edge');continue;}
    if(edge.mode!=='road' || !edge.constructed)reasons.push('not_a_verified_constructed_road');
    if(traversal.edge_sha256!==digest(edge))reasons.push('stale_road_review');
    if(!['forward','reverse'].includes(traversal.direction)){reasons.push('unknown_travel_direction');continue;}
    if(!edge.direction || (edge.direction==='F' && traversal.direction!=='forward') || (edge.direction==='T' && traversal.direction!=='reverse'))reasons.push('wrong_way_or_unknown_direction');
    const [start,end]=traversalEnds(edge,traversal.direction);
    if(!start[0] || !end[0] || !finite(start[1]) || !finite(end[1]))reasons.push('unknown_node_or_level');
    if(prior && digest(prior)!==digest(start))reasons.push('disconnected_or_wrong_level');
    prior=end;
    const points=edge.coordinates.map(p=>project(p,{...frame,horizontalScale:1}));
    if(traversal.direction==='reverse')points.reverse();
    if(path.length && Math.hypot(path.at(-1)[0]-points[0][0],path.at(-1)[1]-points[0][1])>0.5)
      reasons.push('spatial_seam_mismatch');
    const length=segmentsOf(points).reduce((n,s)=>n+s.length,0);
    spans.push([pathLength,pathLength+length]);pathLength+=length;
    path.push(...(path.length?points.slice(1):points));lines.push(points);
  }
  if(!Array.isArray(pattern.coordinates) || pattern.coordinates.length<2)reasons.push('shape_missing');
  else {
    line(pattern.coordinates);
    // Conservative proximity screen; direction/turn legitimacy still needs the recorded evidence above.
    const shape=pattern.coordinates.map(p=>project(p,{...frame,horizontalScale:1}));
    const samples=sampleLine(shape,20);
    if(samples.some(p=>distanceToLines(p,lines)>40))reasons.push('shape_leaves_reviewed_corridor');
    if(path.length>=2) {
      const ordered=orderedStations(samples,segmentsOf(path));
      if(!ordered.ok)reasons.push('shape_traversal_order_or_direction_mismatch');
      else {
        const lo=ordered.stations[0],hi=ordered.stations.at(-1);
        if(hi-lo<0.01 || spans.some(([a,b])=>Math.min(hi,b)-Math.max(lo,a)<0.01))
          reasons.push('unused_or_untraveled_edge');
        // First/last edges may legitimately extend beyond a trip's shape endpoints.
        const corridorSamples=stationedSamples(path,20).filter(s=>s.station>=lo && s.station<=hi).map(s=>s.point);
        if(!orderedStations(corridorSamples,segmentsOf(shape)).ok)reasons.push('traversal_detour_or_backtracking');
      }
    }
  }
  return [...new Set(reasons)];
}

export function buildBackbone({networks,transit,matches,frame=DEFAULT_FRAME}) {
  insist(Array.isArray(networks) && networks.length,'Provide normalized road/rail snapshots');
  insist(transit?.kind==='transit-intake' && transit.schema_version===1,'Provide explicit-window GTFS intake');
  insist(Array.isArray(matches),'Provide reviewed matches, or [] to report unresolved patterns');
  insist(Array.isArray(transit.patterns) && Array.isArray(transit.stops) && Array.isArray(transit.feeds),'Malformed transit intake collections');
  const feedMap=new Map();
  for(const feed of transit.feeds) {
    insist(typeof feed.agency==='string' && feed.agency && !feedMap.has(feed.agency) && /^[a-f0-9]{64}$/.test(feed.source_feed_sha256??''),'Missing, duplicate or invalid feed identity');
    feedMap.set(feed.agency,feed.source_feed_sha256);
  }
  project(frame.origin,frame);
  const sources=[], edgeMap=new Map(), gaps=[], membership=new Map(), locked=new Set();
  for(const network of networks) {
    insist(network.kind==='normalized-transport' && network.schema_version===1,'Unsupported normalized network');
    sourceContract(network.source); sources.push(clone(network.source));
    gaps.push(...clone(network.gaps??[]));
    for(const edge of network.edges) {
      insist(!edgeMap.has(edge.id),'Duplicate normalized edge'); line(edge.coordinates);
      insist(typeof edge.id==='string' && edge.id && edge.source_id===network.source.id && ['road','rail'].includes(edge.mode),'Invalid source edge identity');
      insist(['from_node','to_node','from_level','to_level','direction'].every(k=>Object.hasOwn(edge,k)),'Missing normalized topology fields');
      insist([edge.from_node,edge.to_node].every(n=>n===null || typeof n==='string' && n.length>0) &&
        [edge.from_level,edge.to_level].every(n=>n===null || finite(n)) && [null,'F','T','B'].includes(edge.direction),'Invalid normalized topology values');
      insist(edge.mode!=='road' || edge.constructed===['C','M','constructed','maintained'].includes(edge.physical_status),'Inconsistent construction status');
      insist(edge.geometry_sha256===digest(edge.coordinates),'Source geometry digest mismatch');
      insist(edge.source_file_sha256===network.source.sha256,'Edge source snapshot mismatch');
      edgeMap.set(edge.id,clone(edge));
      if(edge.mode==='rail' || edge.constructed && ['highway','ramp'].includes(edge.kind))locked.add(edge.id);
    }
  }
  const matchMap=new Map(), patternMap=new Map();
  for(const pattern of transit.patterns) {
    insist(!patternMap.has(pattern.id),'Duplicate transit pattern'); patternMap.set(pattern.id,pattern);
    insist(feedMap.get(pattern.agency)===pattern.source_feed_sha256 && /^[a-f0-9]{64}$/.test(pattern.source_feed_sha256??''),'Pattern does not belong to supplied feed snapshot');
  }
  for(const match of matches) {
    insist(patternMap.has(match.pattern_id),'Review refers to absent transit pattern');
    insist(!matchMap.has(match.pattern_id),'Multiple reviews for one transit pattern'); matchMap.set(match.pattern_id,match);
  }
  const busPatterns=transit.patterns.filter(p=>p.mode==='bus'), reviewed=[];
  for(const pattern of busPatterns) {
    const match=matchMap.get(pattern.id), reasons=reviewMatch(pattern,match,edgeMap,frame);
    if(reasons.length) {gaps.push({code:'bus_pattern_unresolved',pattern_id:pattern.id,reasons});continue;}
    reviewed.push({pattern_id:pattern.id,pattern_sha256:patternDigest(pattern),...clone(match)});
    for(const traversal of match.traversals) {
      locked.add(traversal.edge_id);
      if(!membership.has(traversal.edge_id))membership.set(traversal.edge_id,new Set());
      membership.get(traversal.edge_id).add(pattern.id);
    }
  }
  gaps.push(...clone(transit.gaps??[]));
  const edges=[...locked].sort().map(id=>{
    const edge=edgeMap.get(id),patterns=[...(membership.get(id)??[])].sort();
    return {...edge,protected:true,main_street:edge.mode==='road' && patterns.length>0,bus_pattern_ids:patterns,
      projected_xz:edge.coordinates.map(p=>project(p,frame)),
      reservation:{half_width_world_m:edge.mode==='rail'?4:['highway','ramp'].includes(edge.kind)?12:7,
        basis:'provisional_game_design_buffer_not_surveyed_right_of_way'}};
  });
  const stops=clone(transit.stops).sort((a,b)=>a.id.localeCompare(b.id));
  insist(new Set(stops.map(s=>s.id)).size===stops.length,'Duplicate namespaced stop ID');
  const contract={schema_version:1,kind:'protected-transport-backbone',frame:clone(frame),sources,
    service_window:clone(transit.service_window),feeds:clone(transit.feeds),edges,stops,reviewed_matches:reviewed,
    gaps,coverage:{bus_patterns:busPatterns.length,reviewed_bus_patterns:reviewed.length,
      main_street_edges:edges.filter(e=>e.main_street).length,protected_edges:edges.length,stops:stops.length,
      unresolved_gaps:gaps.length,production_coverage_verified:false},
    runtime_ready:false, status:gaps.length?'needs-review':'offline-contract-only'};
  contract.contract_sha256=digest(contract);
  return contract;
}
function checkedContract(contract) {
  insist(contract?.kind==='protected-transport-backbone','Expected protected transport contract');
  const {contract_sha256,...payload}=contract;
  insist(contract_sha256===digest(payload),'Contract content does not match recorded digest');
  for(const collection of ['edges','stops'])insist(Array.isArray(contract[collection]) && new Set(contract[collection].map(item=>item.id)).size===contract[collection].length,'Duplicate contract identity');
  return contract;
}

/** The trusted baseline must be stored separately. A fresh dataset produces a review diff. */
export function compareBackbones(baseline,candidate) {
  checkedContract(baseline); checkedContract(candidate);
  const violations=[];
  if(digest(baseline.frame)!==digest(candidate.frame))violations.push({code:'frame_changed'});
  for(const [collection,label] of [['edges','protected_edge'],['stops','stop']]) {
    const next=new Map(candidate[collection].map(item=>[item.id,item]));
    for(const old of baseline[collection]) {
      if(!next.has(old.id))violations.push({code:`${label}_removed`,id:old.id});
      else if(digest(old)!==digest(next.get(old.id)))violations.push({code:`${label}_changed`,id:old.id});
    }
  }
  return {ok:violations.length===0,violations,additions:{
    edges:candidate.edges.filter(e=>!baseline.edges.some(old=>old.id===e.id)).map(e=>e.id),
    stops:candidate.stops.filter(e=>!baseline.stops.some(old=>old.id===e.id)).map(e=>e.id)},
    baseline_sha256:baseline.contract_sha256,candidate_sha256:candidate.contract_sha256};
}

/** Consume this before generating terrain, buildings, collider surfaces or lanes. */
export function validateDerivedAlignment(backbone,derived) {
  checkedContract(backbone);
  const violations=[], byId=new Map();
  for(const row of derived) {
    if(byId.has(row.edge_id))violations.push({code:'duplicate_derived_edge',id:row.edge_id});
    byId.set(row.edge_id,row);
  }
  for(const edge of backbone.edges) {
    const row=byId.get(edge.id);
    if(!row){violations.push({code:'protected_edge_missing',id:edge.id});continue;}
    if(row.source_geometry_sha256!==edge.geometry_sha256 || digest(row.projected_xz??null)!==digest(edge.projected_xz))
      violations.push({code:'protected_alignment_changed',id:edge.id});
    if(digest(row.topology??null)!==digest({from_node:edge.from_node,to_node:edge.to_node,from_level:edge.from_level,to_level:edge.to_level,direction:edge.direction}))
      violations.push({code:'protected_topology_changed',id:edge.id});
  }
  return {ok:violations.length===0,violations};
}
export function frontageAnchor(backbone,edgeId,stationWorldM,side,setbackWorldM) {
  checkedContract(backbone);
  const edge=backbone.edges.find(e=>e.id===edgeId);
  insist(edge && edge.mode==='road','Unknown protected road frontage');
  insist(finite(stationWorldM) && stationWorldM>=0 && ['left','right'].includes(side) && finite(setbackWorldM) && setbackWorldM>=0,'Invalid frontage binding');
  let remaining=stationWorldM;
  for(let i=1;i<edge.projected_xz.length;i++) {
    const a=edge.projected_xz[i-1],b=edge.projected_xz[i],dx=b[0]-a[0],dz=b[1]-a[1],length=Math.hypot(dx,dz);
    if(length===0)continue;
    if(remaining<=length) {
      const t=remaining/length,sign=side==='left'?1:-1,offset=edge.reservation.half_width_world_m+setbackWorldM;
      return {edge_id:edgeId,source_geometry_sha256:edge.geometry_sha256,station_world_m:stationWorldM,side,setback_world_m:setbackWorldM,
        coordinates_xz:[a[0]+t*dx+sign*dz/length*offset,a[1]+t*dz-sign*dx/length*offset]};
    }
    remaining-=length;
  }
  throw Error('Frontage station exceeds fixed edge length');
}
export function reservationConflicts(backbone,footprints) {
  checkedContract(backbone);
  const conflicts=[];
  for(const footprint of footprints) {
    insist(Array.isArray(footprint.center_xz) && footprint.center_xz.length===2 && footprint.center_xz.every(finite) && finite(footprint.radius_world_m) && footprint.radius_world_m>=0,'Use an explicit conservative footprint radius');
    for(const edge of backbone.edges)if(distanceToLines(footprint.center_xz,[edge.projected_xz])<edge.reservation.half_width_world_m+footprint.radius_world_m)
      conflicts.push({footprint_id:footprint.id,edge_id:edge.id});
  }
  return conflicts;
}

if(process.argv[1] && import.meta.url===pathToFileURL(resolve(process.argv[1])).href) {
  const [command,...args]=process.argv.slice(2);
  const read=path=>JSON.parse(readFileSync(path,'utf8'));
  const write=(path,value)=>writeFileSync(path,JSON.stringify(value,null,2)+'\n');
  if(command==='normalize' && args.length===3) {
    const [input,metadata,output]=args, raw=readFileSync(input), source=read(metadata);
    if(source.sha256 && source.sha256!==bytesDigest(raw))throw Error('Input file SHA-256 mismatch');
    const result=normalizeGeoJSON(JSON.parse(raw),{...source,sha256:bytesDigest(raw)},{mode:source.mode??'road'});
    write(output,result); console.log(JSON.stringify({edges:result.edges.length,gaps:result.gaps.length,runtime_ready:false}));
  } else if(command==='build' && args.length===2) {
    const [input,output]=args, spec=read(input), base=dirname(resolve(input));
    const result=buildBackbone({networks:spec.networks.map(p=>read(resolve(base,p))),transit:read(resolve(base,spec.transit)),matches:read(resolve(base,spec.matches)),frame:spec.frame??DEFAULT_FRAME});
    write(output,result);console.log(JSON.stringify(result.coverage));
  } else if(command==='guard' && args.length===2) {
    const result=compareBackbones(read(args[0]),read(args[1]));console.log(JSON.stringify(result,null,2));if(!result.ok)process.exitCode=1;
  } else throw Error('Usage: protected-transport.mjs normalize input.geojson source.json output.json | build input-manifest.json output.json | guard trusted-baseline.json candidate.json');
}
