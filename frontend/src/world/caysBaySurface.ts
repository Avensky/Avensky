import { BufferGeometry, Float32BufferAttribute } from "three";
import verge from "../../../avenlab-server/src/world/caysBayGround.json" with {type:"json"};
import repair from "../../../avenlab-server/src/world/caysBayRepair.json" with { type: "json" };

type Point = [number,number,number];
type Layer = {layer:number; geometry:BufferGeometry};
const rows = repair.rows;
const xMin = Math.min(...rows.map(r=>r[1])), xMax = Math.max(...rows.map(r=>r[7]));
const zMax = rows[0][0], zMin = rows.at(-1)![0];

export function nearCaysBay(x:number,z:number,margin=0) {
  return x>=xMin-margin && x<=xMax+margin && z>=zMin-margin && z<=zMax+margin;
}

const panels = rows.slice(1).map((b,i)=>{
  const a = rows[i];
  const heights = [a[2],a[4],a[6],a[8],b[2],b[4],b[6],b[8]];
  return {a,b,low:Math.min(...heights)-.65,high:Math.max(...heights)+.65};
});
type Panel = (typeof panels)[number];

export function onCaysBay(x:number,z:number) {
  if(!nearCaysBay(x,z))return false;
  const panel=panels.find(({a,b})=>a[0]>=z && z>=b[0]);
  if(!panel)return false;
  const {a,b}=panel,t=(a[0]-z)/(a[0]-b[0]);
  return x>=a[1]+t*(b[1]-a[1]) && x<=a[7]+t*(b[7]-a[7]);
}

// Each original triangle is cut at the boundary. This preserves the adjoining
// road on the same triangle, including at oblique joins and inside sector seams.
function subtract(panel:Panel,polygon:Point[]):Point[][]|undefined {
  const {a,b,low,high}=panel;
  function distance(side:number,[x,y,z]:Point) {
    const t=(a[0]-z)/(a[0]-b[0]);
    switch(side) {
      case 0:return a[0]-z;
      case 1:return z-b[0];
      case 2:return x-a[1]-t*(b[1]-a[1]);
      case 3:return a[7]+t*(b[7]-a[7])-x;
      case 4:return y-low;
      default:return high-y;
    }
  }
  let inside=polygon;
  const outside:Point[][]=[];
  for(let side=0;side<6;side++){
    if(inside.every(p=>distance(side,p)<=0))return;
    const keep:Point[]=[],rest:Point[]=[];
    let u=inside.at(-1)!,du=distance(side,u);
    for(const v of inside) {
      const dv=distance(side,v);
      if(du*dv<0){
        const [l,h,dl,dh]=du<dv?[u,v,du,dv] as const:[v,u,dv,du] as const;
        const t=-dl/(dh-dl);
        const p:Point=[l[0]+t*(h[0]-l[0]),l[1]+t*(h[1]-l[1]),l[2]+t*(h[2]-l[2])];
        keep.push(p);rest.push(p);
      }
      if(dv>=0)keep.push(v);
      if(dv<=0)rest.push(v);
      u=v;du=dv;
    }
    if(keep.length<3)return;
    if(rest.length>=3)outside.push(rest);
    inside=keep;
  }
  return outside;
}

export function trimCaysBayLayers(layers:Layer[]) {
  for(const {geometry,layer} of layers) {
    if(layer>4)continue;
    if(!geometry.boundingSphere)geometry.computeBoundingSphere();
    const s=geometry.boundingSphere!;
    if(!nearCaysBay(s.center.x,s.center.z,s.radius))continue;
    const position=geometry.getAttribute("position"),idx=geometry.getIndex();
    const count=idx?.count ?? position.count;
    const vertices=Array.from({length:position.count},(_,i):Point=>[position.getX(i),position.getY(i),position.getZ(i)]);
    const out:number[]=[],indices:number[]=[];
    const shared=new Map<string,number>();
    function vertex(p:Point) {
      const f=p.map(Math.fround),key=f.join(",");
      let n=shared.get(key);
      if(n===undefined){n=out.length/3;shared.set(key,n);out.push(...f);}
      return n;
    }
    let changed=false;
    for(let i=0;i<count;i+=3){
      const face=[0,1,2].map(k=>vertices[idx?idx.getX(i+k):i+k]);
      let pieces=[face];
      if(!face.every(p=>p[0]<xMin) && !face.every(p=>p[0]>xMax)) {
        for(const panel of panels){
          if(face.every(p=>p[2]>=panel.a[0]) || face.every(p=>p[2]<=panel.b[0]))continue;
          pieces=pieces.flatMap(poly=>{
            const remaining=subtract(panel,poly);
            if(remaining===undefined)return [poly];
            changed=true;
            return remaining;
          });
        }
      }
      for(const p of pieces)for(let k=2;k<p.length;k++){
        const [a,b,c]=[p[0],p[k-1],p[k]];
        if(p!==face && Math.abs((b[0]-a[0])*(c[2]-a[2])-(b[2]-a[2])*(c[0]-a[0]))<=1e-7)continue;
        indices.push(vertex(a),vertex(b),vertex(c));
      }
    }
    if(!changed)continue;
    geometry.setAttribute("position",new Float32BufferAttribute(out,3));
    geometry.deleteAttribute("normal");
    geometry.setIndex(indices);
    geometry.computeVertexNormals();
    geometry.computeBoundingSphere();
  }
}

function roadsideGround():Layer[] {
  const vertices:number[]=[];
  // The normal packet uses local east and south, in metres from this UTM tie.
  const [ox,northing]=[484724.3651178514,3619815.3866035114];
  for(const {key,rows:heights} of verge.tiles) {
    const point=(r:number,c:number):Point=>[key[0]-ox+5*c,heights[r][c],northing-key[1]+5*r];
    for(let r=0;r<2;r++)for(let c=0;c<2;c++) {
      const nw=point(r,c),sw=point(r+1,c),ne=point(r,c+1),se=point(r+1,c+1);
      vertices.push(...nw,...sw,...ne,...ne,...sw,...se);
    }
  }
  const geometry=new BufferGeometry();
  geometry.setAttribute("position",new Float32BufferAttribute(vertices,3));
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();
  const layers=[{layer:1,geometry}];
  trimCaysBayLayers(layers);
  return layers;
}

export function caysBaySurface():Layer[] {
  const surfaces:number[][]=[[],[],[]];
  const paint:number[]=[];
  function strip(dest:number[],a:Point,b:Point,c:Point,d:Point) {
    if(a[0]<b[0])dest.push(...a,...b,...c);
    if(c[0]<d[0])dest.push(...b,...d,...c);
  }
  function point(r:number[],i:number):Point {return [r[i],r[i+1],r[0]];}
  let station=0;
  for(const {a,b} of panels) {
    for(let lane=0;lane<3;lane++){
      const c=1+lane*2;
      strip(surfaces[lane],point(a,c),point(a,c+2),point(b,c),point(b,c+2));
    }
    const length=Math.hypot(b[3]-a[3],b[0]-a[0]);
    function mark(c:number,start:number,end:number,width:number) {
      const edge=(s:number,dx:number):Point=>{
        const t=s/length;
        return [a[c]+t*(b[c]-a[c])+dx,a[c+1]+t*(b[c+1]-a[c+1])+.012,a[0]+t*(b[0]-a[0])];
      };
      strip(paint,edge(start,-width/2),edge(start,width/2),edge(end,-width/2),edge(end,width/2));
    }
    mark(5,0,length,.13);
    for(let s=0;s<length-1e-7;){
      const phase=(station+s)%12;
      const end=Math.min(length,s+(phase<3?3-phase:12-phase));
      if(phase<3)mark(3,s,end,.12);
      s=Math.max(end,s+1e-7);
    }
    station+=length;
  }
  const result=roadsideGround();
  function add(layer:number,xyz:number[]) {
    if(!xyz.length)return;
    const geometry=new BufferGeometry();
    geometry.setAttribute("position",new Float32BufferAttribute(xyz,3));
    geometry.computeVertexNormals();
    geometry.computeBoundingSphere();
    result.push({layer,geometry});
  }
  add(7,surfaces[0].concat(surfaces[1])); // detailed concrete in both travel lanes
  add(2,surfaces[2]); // darker paved shoulder
  add(3,paint);
  return result;
}
