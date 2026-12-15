import {readFileSync, writeFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {southBaySource} from '../frontend/src/worldBuilder/generation/southBayCorridors.ts';
import {landSurvey} from '../frontend/src/worldBuilder/generation/landSurvey.ts';

const round = n => Number(n.toFixed(8));
const point = row => [row[0], row[1], row[2]];

function trimGuide(guides, boundary, start) {
  let closest={index:start?0:guides.length-2,t:start?0:1,error:Infinity};
  for(let i=1;i<guides.length;i++) {
    const a=guides[i-1],b=guides[i],dx=b[0]-a[0],dz=b[2]-a[2],length=dx*dx+dz*dz;
    if(length<1e-10)continue;
    const t=Math.max(0,Math.min(1,((boundary[0]-a[0])*dx+(boundary[2]-a[2])*dz)/length));
    const error=Math.hypot(boundary[0]-a[0]-t*dx,boundary[2]-a[2]-t*dz);
    if(error<closest.error)closest={index:i-1,t,error};
  }
  // An authored boundary can sit inside the physical first span. Collapse every
  // earlier guide row, not just the cap, so a setback cannot make a reverse leg.
  if(start) {
    const end=closest.index+(closest.t>.999999?1:0);
    for(let i=0;i<=end;i++)guides[i]=boundary;
  }else{
    const begin=closest.index+(closest.t<.000001?0:1);
    for(let i=begin;i<guides.length;i++)guides[i]=boundary;
  }
}

/** Convert the sealed source sections into a small, editable native lane catalog. */
export function buildSouthBayNavigation(native) {
  const geometry = native.source ?? southBaySource;
  const sourceRoads = native.roads ?? geometry.roads;
  const roads = new Map(sourceRoads.map(road => [road.id, road]));
  const objects = new Map(native.objects.map(object => [object.id, object]));
  const sourceEdges = geometry.edges;
  const originalRoads = new Set(geometry.roads.map(road => road.id));
  const sections = {};
  const extraEdges = [];
  for (const road of sourceRoads) {
    if (originalRoads.has(road.id)) continue;
    extraEdges.push({id:road.id, roadId:road.id, from:road.from, to:road.to});
  }
  for (const [id, section] of Object.entries(native.sectionCatalog)) {
    const road = roads.get(section.roadId), object = objects.get(id);
    if (!road || !object?.terrain || object.terrain.columns !== 2)
      throw Error('Missing South Bay native road section: ' + id);
    const source = section.sourceTransform;
    const angle = -source.yaw*Math.PI/180, cosine = Math.cos(angle), sine = Math.sin(angle);
    const normalize = p => {
      const x=p[0]-source.position[0], z=p[2]-source.position[2];
      return [(cosine*x+sine*z)/source.size[0], (p[1]-source.position[1])/source.size[1],
        (-sine*x+cosine*z)/source.size[2]].map(round);
    };
    const count = road.lanes.forward;
    const freeway = road.kind === 'freeway' || road.kind === 'transition';
    const guides = section.retainedSourceRows.map((index, i) => {
      if (section.guideRows) return section.guideRows[i];
      const row = road.rows[index], p = point(row);
      if (freeway) {
        const outside = (count-1)*3.65/2;
        p[0]+=row[3]*outside; p[2]+=row[4]*outside;
      }
      return p;
    });
    if (section.first) trimGuide(guides,section.navStart,true);
    if (section.last) trimGuide(guides,section.navEnd,false);
    const pavement=landSurvey([object]);
    for(let i=0;i<guides.length;i++){
      const p=guides[i],y=pavement(p[0],p[2]);
      guides[i]=[p[0],y??p[1],p[2]];
    }
    if (guides.length*2 !== object.terrain.points.length)
      throw Error('South Bay guide and mesh row count differ: ' + id);
    const offsets = guides.map((p, i) => {
      const a=object.terrain.points[i*2], b=object.terrain.points[i*2+1], q=normalize(p);
      return q.map((n, axis) => round(n-(a[axis]+b[axis])/2));
    });
    const forward = sourceEdges.find(edge => edge.roadId===road.id && edge.from===road.from)
      ?? extraEdges.find(edge => edge.roadId===road.id);
    const reverse = road.oneWay ? undefined : sourceEdges.find(edge => edge.roadId===road.id && edge.from===road.to);
    if (!forward || (!road.oneWay && !reverse)) throw Error('Missing directed South Bay edge: ' + id);
    const laneWidth = Math.min(3.65, road.width/(road.lanes.forward+road.lanes.backward));
    sections[id] = {
      roadId:road.id, kind:road.kind, first:section.first, last:section.last, forwardEdge:forward.id,
      startStation:section.startStation, endStation:section.endStation, lanes:road.lanes, width:road.width,
      ...(reverse && {reverseEdge:reverse.id}),
      sourceSize:source.size.map(round), offsets,
      centers: Array.from({length:count},(_,i) => round(road.oneWay
        ? freeway ? (i-count+1)*laneWidth : (i-(count-1)/2)*laneWidth
        : (i+.5)*laneWidth)),
      ...(section.nativeStartNode && {nodeStart:normalize(section.nativeStartNode)}),
      ...(section.nativeEndNode && {nodeEnd:normalize(section.nativeEndNode)}),
      externalRoadPrefixes:section.externalRoadPrefixes ?? [],
    };
  }
  for(const approach of native.approaches??[]){
    const object=objects.get(approach.objectId);
    if(!object?.terrain||object.terrain.columns!==2||object.yaw!==0)
      throw Error('Missing reconciled native street: '+approach.objectId);
    const points=object.terrain.points,guides=[];
    for(let i=0;i<points.length;i+=2)guides.push(points[i].map((n,k)=>
      object.position[k]+(n+points[i+1][k])/2*object.size[k]));
    trimGuide(guides,approach.navStart,true);trimGuide(guides,approach.navEnd,false);
    const pavement=landSurvey([object]);
    const offsets=guides.map((p,i)=>{
      const y=pavement(p[0],p[2]);if(y!==undefined)p[1]=y;
      return p.map((n,k)=>round((n-object.position[k])/object.size[k]-(points[2*i][k]+points[2*i+1][k])/2));
    });
    sections[object.id]={roadId:object.id,kind:'street',legacyApproach:true,first:true,last:true,
      startStation:0,endStation:Math.hypot(approach.navEnd[0]-approach.navStart[0],approach.navEnd[2]-approach.navStart[2]),
      lanes:{forward:1,backward:1},width:approach.width,
      forwardEdge:object.id+':forward',reverseEdge:object.id+':reverse',
      sourceSize:object.size.map(round),offsets,centers:[round(approach.width*.24)],externalRoadPrefixes:[]};
  }
  const connections = geometry.connections.map(connection => [connection.fromEdge, connection.toEdge]);
  // Only the authored transition mouth joins a reviewed boundary. The two
  // opposing transition ribbons never create a U-turn at their shared old socket.
  for (const transition of extraEdges) for (const edge of sourceEdges) {
    if (transition.to===edge.from) connections.push([transition.id,edge.id]);
    if (edge.to===transition.from) connections.push([edge.id,transition.id]);
  }
  return {version:1, sections, connections};
}

export function writeSouthBayNavigation(native, check=false) {
  const file = new URL('../frontend/src/worldBuilder/roads/southBayRoadSections.json', import.meta.url);
  const bytes=JSON.stringify(buildSouthBayNavigation(native))+'\n';
  if (check) {
    if (readFileSync(file,'utf8')!==bytes) throw Error('Rebuild South Bay native lane sections');
  } else writeFileSync(file,bytes);
  return {sections:Object.keys(native.sectionCatalog).length, bytes:Buffer.byteLength(bytes)};
}

if (process.argv[1]===fileURLToPath(import.meta.url)) {
  throw Error('Rebuild native roads and their lane sections together with node scripts/build-binational-practice.mjs');
}
