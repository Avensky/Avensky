// GeoJSON positions are lon/lat. The graph is in local game metres, +X east
// and +Z south. Faces follow the right side of each street (positive XZ area).
export type Point = [number,number];
export type StreetGraph = {
  origin:Point;
  nodes:Point[];
  edges:{a:number;b:number;name:string}[];
  blocks:number[][];
};

type Line = {name:string; points:Point[]};
const maxBytes=256*1024, maxEdges=96;
const edgeLimit="Crop a smaller district with at most 96 street segments after intersections.";
const distance=(a:Point,b:Point)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
const minus=(a:Point,b:Point):Point=>[a[0]-b[0],a[1]-b[1]];
const cross=(a:Point,b:Point)=>a[0]*b[1]-a[1]*b[0];
const dot=(a:Point,b:Point)=>a[0]*b[0]+a[1]*b[1];

function sourceLines(text:string) {
  if(text.length>maxBytes || new TextEncoder().encode(text).length>maxBytes)
    throw Error("Choose GeoJSON up to 256 KiB.");
  let data;
  try {data=JSON.parse(text);}
  catch {throw Error("Use valid GeoJSON with street centerlines.");}
  if(data?.type!=="FeatureCollection" || !Array.isArray(data.features) || !data.features.length)
    throw Error("Choose a GeoJSON FeatureCollection containing streets.");
  const crs=data.crs?.properties?.name;
  if(data.crs!=null && (typeof crs!=="string" || !/[:/](4326|CRS84)$/i.test(crs)))
    throw Error("Export GeoJSON in WGS84 longitude and latitude.");
  let remaining=512;
  const lines:Line[]=[];
  for(const feature of data.features){
    const geometry=feature?.geometry;
    if(feature?.type!=="Feature" || (geometry?.type!=="LineString" && geometry?.type!=="MultiLineString"))
      throw Error("Use only LineString or MultiLineString street features.");
    if(feature.properties!=null && (typeof feature.properties!=="object" || Array.isArray(feature.properties)))
      throw Error("Use a GeoJSON properties object for each street.");
    let name="";
    for(const [key,value] of Object.entries(feature.properties??{})){
      const field=key.toLowerCase().replaceAll("_","");
      if(!name && ["name","roadname","street","streetname","fullname","fullstreetname"].includes(field) && typeof value==="string")
        name=value.replace(/\s+/g," ").trim().slice(0,56).replace(/[\ud800-\udbff]$/,"");
      if(value==null || !["layer","bridge","tunnel","isbridge","istunnel"].includes(field))continue;
      if(typeof value==="object" || !/^(?:|0(?:\.0+)?|no|false|none|ground)$/i.test(String(value).trim()))
        throw Error("Import surface streets only. Remove bridges, tunnels and other levels.");
    }
    const paths=geometry.type==="LineString"?[geometry.coordinates]:geometry.coordinates;
    if(!Array.isArray(paths) || !paths.length)throw Error("A street needs coordinates.");
    for(const path of paths){
      if(!Array.isArray(path) || path.length<2)throw Error("Each street needs at least two positions.");
      remaining-=path.length;
      if(remaining<0)throw Error("Simplify this area to at most 512 source positions.");
      for(const p of path){
        if(!Array.isArray(p) || p.length!==2 || !p.every(Number.isFinite) || Math.abs(p[0])>180 || Math.abs(p[1])>85)
          throw Error("Use 2D WGS84 [longitude, latitude] positions within 85° of the equator.");
      }
      lines.push({name:name||"Street "+(lines.length+1),points:path});
    }
  }
  return lines;
}

// Keep the local tangent approximation confined to a neighbourhood. Collapse
// redundant samples before noding so survey vertices don't create tiny roads.
function project(lines:Line[],scale:number) {
  const all=lines.flatMap(l=>l.points);
  const bounds=(i:number)=>Math.min(...all.map(p=>p[i]))/2+Math.max(...all.map(p=>p[i]))/2;
  const origin:Point=[bounds(0),bounds(1)];
  const phi=origin[1]*Math.PI/180, e2=.00669437999014, w=1-e2*Math.sin(phi)**2;
  const degree=6378137*Math.PI/180/Math.sqrt(w);
  for(const line of lines){
    const points:Point[]=[];
    for(const [lon,lat] of line.points){
      const p:Point=[(lon-origin[0])*degree*Math.cos(phi),(origin[1]-lat)*degree*(1-e2)/w];
      if(Math.max(Math.abs(p[0]),Math.abs(p[1]))*scale>500.001)
        throw Error("Crop the district to at most 1 km per side after scaling.");
      const b=points.at(-1), a=points.at(-2);
      if(b && distance(b,p)<.01)continue;
      if(a && b && dot(minus(b,a),minus(p,b))>0 &&
          Math.abs(cross(minus(p,a),minus(b,a)))<.1*distance(a,p))points.pop();
      points.push(p);
    }
    line.points=points;
  }
  return origin;
}

// Walk each directed half-edge exactly once. At its destination take the
// preceding neighbour in angle order. The outside walk has negative area.
function blockRings(nodes:Point[],edges:StreetGraph["edges"]) {
  const around=nodes.map(():number[]=>[]);
  for(const {a,b} of edges){around[a].push(b);around[b].push(a);}
  const connected=new Set([0]);
  for(const i of connected)for(const j of around[i])connected.add(j);
  if(connected.size!==nodes.length)throw Error("Select a single connected street network.");
  // Remove cul-de-sacs from the boundary walk only. They remain drivable.
  const leaves=around.flatMap((n,i)=>n.length===1?[i]:[]);
  for(const i of leaves){
    const j=around[i].pop();
    if(j===undefined)continue;
    around[j].splice(around[j].indexOf(i),1);
    if(around[j].length===1)leaves.push(j);
  }
  for(const [i,neighbours] of around.entries()){
    const angle=(j:number)=>Math.atan2(nodes[j][1]-nodes[i][1],nodes[j][0]-nodes[i][0]);
    neighbours.sort((a,b)=>angle(a)-angle(b));
  }
  const seen=new Set<number>(), faces:number[][]=[];
  for(const [i,neighbours] of around.entries())for(const j of neighbours){
    let a=i,b=j,area=0;
    const ring:number[]=[];
    while(!seen.has(a*nodes.length+b)){
      seen.add(a*nodes.length+b);
      ring.push(a);
      area+=cross(nodes[a],nodes[b]);
      const next=around[b];
      [a,b]=[b,next[(next.indexOf(a)+next.length-1)%next.length]];
    }
    if(area<=1e-5)continue;
    if(new Set(ring).size!==ring.length)throw Error("Split nested blocks into simpler street loops.");
    faces.push(ring);
  }
  if(faces.length!==edges.length-nodes.length+1)throw Error("Check overlapping roads and narrow blocks.");
  const center=(ring:number[],axis:number)=>ring.reduce((sum,i)=>sum+nodes[i][axis],0)/ring.length;
  return faces.sort((a,b)=>center(a,1)-center(b,1)||center(a,0)-center(b,0));
}

export function readStreets(text:string,scale:number):StreetGraph {
  if(!Number.isFinite(scale) || scale<.55 || scale>1)throw Error("Choose a distance scale of 55–100%.");
  const lines=sourceLines(text),origin=project(lines,scale);
  const nodes:Point[]=[], edges:StreetGraph["edges"]=[];
  // Snap in source metres so changing game scale preserves intersection IDs.
  const node=(point:Point)=>{
    const existing=nodes.findIndex(p=>distance(point,p)<=1);
    if(existing!==-1)return existing;
    if(nodes.length>maxEdges)throw Error(edgeLimit);
    return nodes.push(point)-1;
  };
  const segments:{a:number;b:number;name:string;cuts:Set<number>}[]=[];
  for(const {name,points} of lines){
    const path=points.map(node);
    if(path.every(i=>i===path[0]))throw Error("A street collapses to a single point.");
    for(let i=1;i<path.length;i++){
      const a=path[i-1],b=path[i];
      if(a!==b)segments.push({a,b,name,cuts:new Set([a,b])});
    }
  }
  // Intersect the original centerlines before any scenery or pavement is
  // generated. Shared endpoints, T joins and collinear overlaps are split below.
  for(const [i,s] of segments.entries())for(let j=0;j<i;j++){
    const t=segments[j],a=nodes[s.a],b=nodes[t.a];
    const u=minus(nodes[s.b],a),v=minus(nodes[t.b],b),delta=minus(b,a);
    const denom=cross(u,v);
    if(Math.abs(denom)<1e-7)continue;
    const k=cross(delta,v)/denom,m=cross(delta,u)/denom;
    if(k<0 || k>1 || m<0 || m>1)continue;
    const id=node([a[0]+k*u[0],a[1]+k*u[1]]);
    s.cuts.add(id);t.cuts.add(id);
  }
  const used=new Set<number>();
  for(const {a,b,name,cuts} of segments){
    const axis=minus(nodes[b],nodes[a]),length=distance(nodes[a],nodes[b]);
    const along=(i:number)=>dot(minus(nodes[i],nodes[a]),axis)/length;
    for(let i=0;i<nodes.length;i++){
      if(along(i)>0 && along(i)<length && Math.abs(cross(minus(nodes[i],nodes[a]),axis))<=length)cuts.add(i);
    }
    const ids=[...cuts].sort((u,v)=>along(u)-along(v));
    for(let i=1;i<ids.length;i++){
      const start=ids[i-1],end=ids[i];
      const key=Math.min(start,end)*nodes.length+Math.max(start,end);
      if(used.has(key))continue;
      if(distance(nodes[start],nodes[end])*scale<11.999)
        throw Error("Some junctions are under 12 m apart. Simplify the streets or increase scale.");
      if(edges.length>=maxEdges)throw Error(edgeLimit);
      used.add(key);
      edges.push({a:start,b:end,name});
    }
  }
  const blocks=blockRings(nodes,edges);
  return {origin,nodes:nodes.map(([x,z]):Point=>[x*scale,z*scale]),edges,blocks};
}
