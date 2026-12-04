import { BufferGeometry, Color, Float32BufferAttribute } from "three";
import type { LayoutObject, V3 } from "../document/layoutDocument.ts";
import { excavationRun } from "../generation/excavationProfile.ts";

type Module={positions:number[];colors:number[]};
export type TunnelKit={entry:Module;inside:Module};

// Read only the two named OBJ groups. Never follow material paths or import
// the supplier's pavement over the map's painted driving surface.
export type Style="A"|"B"|"C";
export function readTunnel(text:string,style:Style="B"):TunnelKit {
  if(text.length>8*1024*1024) throw Error("Choose Tunnelsystem.obj under 8 MiB.");
  const kit:TunnelKit={entry:{positions:[],colors:[]},inside:{positions:[],colors:[]}};
  const vertices:V3[]=[];
  let group="",material="";
  const tile=new Color("#88a9b5"),trim=new Color("#acb4b9"),stone=new Color("#777e84"),wall=new Color("#b9b4a6"),kerb=new Color("#877d6d");
  for(const line of text.split("\n")) {
    const [key,...data]=line.trim().split(/\s+/);
    if(key==="v") {
      if(vertices.length>=100000) throw Error("Too many tunnel vertices.");
      vertices.push([Number(data[0]),Number(data[1]),Number(data[2])]);
    }
    if(key==="g") group=data[0];
    if(key==="usemtl") material=data[0];
    if(key!=="f" || (group!=="Straight"+style && group!=="Entrance"+style) || material==="EntranceASG") continue;
    const entry=group==="Entrance"+style,part=entry?kit.entry:kit.inside;
    const color=material==="EntranceASG1"?kerb:material==="EntranceASG2"?trim:material==="EntranceBSG"?wall:material==="EntranceCSG"?tile:stone;
    if(data.length>16 || part.positions.length>90000) throw Error("Unexpected tunnel topology.");
    for(let i=2;i<data.length;i++) for(const token of [data[0],data[i-1],data[i]]) {
      const v=vertices[Number(token.split("/")[0])-1];
      if(!v || !v.every(Number.isFinite)) throw Error("Invalid tunnel vertex.");
      const [x,y,z]=[v[0]/100,v[1]/100,v[2]/100+(entry?14:0)];
      if(Math.abs(x)>12 || y<-.1 || y>14 || Math.abs(z)>8) throw Error("Unexpected tunnel scale.");
      part.positions.push(x/9.142,y/10.24,z/14+.5);
      part.colors.push(color.r,color.g,color.b);
    }
  }
  if(!kit.entry.positions.length || !kit.inside.positions.length) throw Error("Choose Tunnelsystem.obj with Entrance"+style+" and Straight"+style+".");
  return kit;
}

const same=(a:V3,b:V3)=>Math.hypot(a[0]-b[0],a[1]-b[1],a[2]-b[2])<.01;
export function fitTunnel(kit:TunnelKit,objects:LayoutObject[],exclude:string|null=null) {
  const byId=new Map(objects.map(o=>[o.id,o]));
  const spans=objects.flatMap(floor=>{
    if(floor.piece!=="excavated-road" || !floor.id.endsWith("-floor")) return [];
    const prefix=floor.id.slice(0,-5),roof=byId.get(prefix+"roof");
    const left=byId.get(prefix+"wall-left"),right=byId.get(prefix+"wall-right");
    if(!roof || !left || !right || roof.piece!=="excavated-tunnel-roof") return [];
    const run=excavationRun(floor);
    if(!run || run.width<7 || run.width>24) return [];
    const {a,b,width}=run,height=roof.position[1]-(a[1]+b[1])/2;
    const len=Math.hypot(b[0]-a[0],b[2]-a[2]);
    if(height<4 || height>14 || len<1 || len>384) return [];
    const nx=(b[2]-a[2])/len,nz=(a[0]-b[0])/len,half=width/Math.sqrt(3)+.4;
    const ok=(o:LayoutObject,offset:number)=>Math.hypot(o.position[0]-floor.position[0]-offset*nx,
      o.position[2]-floor.position[2]-offset*nz)<.02 && Math.abs(o.yaw-floor.yaw)<.01;
    if(!ok(roof,0) || !ok(left,-half-.3) || !ok(right,half+.3)) return [];
    const across=floor.parts[0].rise?2:0,along=2-across;
    const compatible=(o:LayoutObject,w:number,l:number,h:number,y:number)=>{
      const part=o.parts[0];
      return o.solid && o.parts.length===1 && part.shape==="box" && part.solid!==false &&
        Math.abs(o.position[1]-y)<.01 && Math.abs(o.size[across]-w)<.01 &&
        Math.abs(o.size[along]-l)<.01 && Math.abs(o.size[1]*part.size[1]-h)<.01 &&
        Math.abs((part.rise??0)*o.size[1]-(b[1]-a[1])*l/len)<.01;
    };
    if(!compatible(roof,floor.size[across],floor.size[along],.6,roof.position[1]) ||
      ![left,right].every(o=>o.piece==="excavated-retaining-wall" && compatible(o,.6,len+.18,height,(a[1]+b[1])/2))) return [];
    return [{a,b,len,nx,nz,half,height,roof,left,right,floor}];
  });
  const positions:number[]=[],colors:number[]=[],uv:number[]=[],hidden=new Set<string>(),ends:{end:number;id:string}[]=[];
  const stations=new Map<typeof spans[number],number>();
  for(const span of spans) {
    const {a,b,nx,nz,height,half,len,roof,left,right,floor}=span;
    if([floor,roof,left,right].some(o=>o.id===exclude)) continue;
    const prev=spans.find(s=>s!==span && same(s.b,a)),next=spans.find(s=>s!==span && same(s.a,b));
    const station=prev?stations.get(prev)??0:0;
    function edge(other:typeof span|undefined) {
      if(!other) return [nx*half,nz*half];
      const k=(half+other.half)/2/Math.max(1,1+nx*other.nx+nz*other.nz);
      return [(nx+other.nx)*k,(nz+other.nz)*k];
    }
    const start=edge(prev),finish=edge(next);
    const count=Math.max(!prev&&!next?2:1,Math.round(len/14));
    if(positions.length+count*Math.max(kit.entry.positions.length,kit.inside.positions.length)>3000000) continue;
    for(let j=0;j<count;j++) {
      const reverse=!next && j===count-1;
      const part=reverse || (!prev && !j)?kit.entry:kit.inside;
      for(let i=0;i<part.positions.length;i+=3) {
        const u=part.positions[i]*(reverse?-1:1),v=part.positions[i+1],w=part.positions[i+2];
        const t=(j+(reverse?1-w:w))/count;
        positions.push(a[0]+(b[0]-a[0])*t+u*(start[0]+(finish[0]-start[0])*t),
          a[1]+(b[1]-a[1])*t+height*v,a[2]+(b[2]-a[2])*t+u*(start[1]+(finish[1]-start[1])*t));
        // Cylindrical projection keeps a tiling wall finish off the driving slab.
        uv.push(Math.atan2(u,v)*half/4,(station+t*len)/4);
        colors.push(part.colors[i],part.colors[i+1],part.colors[i+2]);
      }
    }
    for(const o of [roof,left,right]) hidden.add(o.id);
    stations.set(span,station+len);
    ends.push({end:positions.length/9,id:roof.id});
  }
  const geometry=new BufferGeometry();
  geometry.setAttribute("position",new Float32BufferAttribute(positions,3));
  geometry.setAttribute("color",new Float32BufferAttribute(colors,3));
  geometry.setAttribute("uv",new Float32BufferAttribute(uv,2));
  geometry.computeVertexNormals();
  return {geometry,hidden,ends};
}
