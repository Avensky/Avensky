// Bake vector plates from the original Free Drive exterior. A depth buffer
// resolves balcony, window and roof occlusion before tracing the visible
// color regions. The review needs no WebGL, image service or polygon sorting.
import { readFileSync, writeFileSync } from "node:fs";
import { hotelDelFaces } from "./src/world/hotelDelArchitecture.ts";
import { hotelBallroom as ballroom, hotelCrownRoom as crown } from "./src/worldBuilder/roads/hotelDel.ts";

const w=640, h=500;
const cameras=[
  {eye:[-.40,.37,1], target:[-38,14,45], width:74, pin:[ballroom.x,ballroom.height,ballroom.z]},
  {eye:[.74,.48,1], target:[26,10,40], width:77, pin:[crown.x,16.2,crown.z]},
  {eye:[-.12,.25,1], target:[-3,8,49], width:67, pin:[-3,5.6,57]},
  {eye:[.42,1.85,1], target:[0,0,-2], width:105, pin:[-1,1.23,0]},
];

function pixels(view) {
  const [ex,ey,ez]=view.eye,flat=Math.hypot(ex,ez),norm=Math.hypot(ex,ey,ez);
  function project([x,y,z]) {
    x-=view.target[0];y-=view.target[1];z-=view.target[2];
    const d=(x*ex+z*ez)/flat, scale=w/view.width;
    return [w/2+(x*ez-z*ex)/flat*scale,h/2+(ey*d-y*flat)/norm*scale,(flat*d+ey*y)/norm];
  }
  const image=new Uint32Array(w*h),depth=new Float64Array(w*h).fill(-Infinity);
  function triangle(a,b,c,tone) {
    const dx=b[0]-a[0],dy=b[1]-a[1],ux=c[0]-a[0],uy=c[1]-a[1],area=dx*uy-dy*ux;
    if(area>=-.001)return;
    const x0=Math.max(0,Math.floor(Math.min(a[0],b[0],c[0]))),x1=Math.min(w-1,Math.ceil(Math.max(a[0],b[0],c[0])));
    const y0=Math.max(0,Math.floor(Math.min(a[1],b[1],c[1]))),y1=Math.min(h-1,Math.ceil(Math.max(a[1],b[1],c[1])));
    for(let y=y0;y<=y1;y++)for(let x=x0;x<=x1;x++) {
      const u=((x+.5-a[0])*uy-(y+.5-a[1])*ux)/area;
      const v=(dx*(y+.5-a[1])-dy*(x+.5-a[0]))/area;
      if(u<0 || v<0 || u+v>1)continue;
      const d=a[2]+u*(b[2]-a[2])+v*(c[2]-a[2]),i=y*w+x;
      if(d>=depth[i]) { depth[i]=d;image[i]=tone; }
    }
  }
  const faces=hotelDelFaces();
  for(const shadow of [true,false])for(const {color,vertices} of faces) {
    const p=vertices.map(([x,y,z])=>project(shadow?[x+.4*Math.max(y,0),-.03,z-.33*Math.max(y,0)]:[x,Math.max(0,y),z]));
    const [a,b,c]=vertices;
    const ux=b[0]-a[0],uy=b[1]-a[1],uz=b[2]-a[2],vx=c[0]-a[0],vy=c[1]-a[1],vz=c[2]-a[2];
    const nx=uy*vz-uz*vy,ny=uz*vx-ux*vz,nz=ux*vy-uy*vx;
    const light=(-.55*nx+.78*ny+.30*nz)/Math.max(.001,Math.hypot(nx,ny,nz));
    const shade=.85+.15*Math.round(light*6)/6;
    const channel=i=>Math.min(255,Math.round(parseInt(color.slice(i,i+2),16)*shade));
    const tone=shadow?0xc1bfb0:(channel(1)<<16 | channel(3)<<8 | channel(5));
    for(let i=2;i<p.length;i++)triangle(p[0],p[i-1],p[i],tone);
  }
  return {image,pin:project(view.pin).slice(0,2).map(q=>Math.round(q)/2)};
}

// Douglas-Peucker reduction preserves the silhouettes and window openings
// to within half a display pixel. Split closed contours at their halfway point.
function simplify(points,start,end,keep) {
  if(end<=start+1)return;
  const [x,z]=points[start],dx=points[end][0]-x,dz=points[end][1]-z,length=dx*dx+dz*dz;
  let furthest=-1,error=.9*.9;
  for(let i=start+1;i<end;i++){
    const u=points[i][0]-x,v=points[i][1]-z;
    const t=length?Math.max(0,Math.min(1,(u*dx+v*dz)/length)):0;
    const square=(u-t*dx)**2+(v-t*dz)**2;
    if(square>error){furthest=i;error=square;}
  }
  if(furthest<0)return;
  keep[furthest]=true;simplify(points,start,furthest,keep);simplify(points,furthest,end,keep);
}
function trace(view) {
  const {image,pin}=pixels(view),groups=new Map(),stride=w+1;
  function edge(group,start,dir) {
    group.set(start,(group.get(start)??0)|(1<<dir));
  }
  for(let y=0;y<h;y++)for(let x=0;x<w;x++) {
    const i=y*w+x,color=image[i];if(!color)continue;
    let group=groups.get(color);if(!group){group=new Map();groups.set(color,group);}
    const n=y*stride+x;
    if(y===0||image[i-w]!==color)edge(group,n,0);
    if(x===w-1||image[i+1]!==color)edge(group,n+1,1);
    if(y===h-1||image[i+w]!==color)edge(group,n+stride+1,2);
    if(x===0||image[i-1]!==color)edge(group,n+stride,3);
  }
  const paths=[];
  for(const [tone,group] of groups) {
    let d="";
    while(group.size) {
      const start=group.keys().next().value,points=[];
      let p=start,dir=0;
      do {
        const mask=group.get(p);
        const take=[(dir+1)%4,dir,(dir+3)%4,(dir+2)%4].find(v=>mask&(1<<v));
        if(take===undefined)throw new Error("Open hotel contour");
        if(take!==dir||!points.length)points.push([p%stride,Math.floor(p/stride)]);
        const remains=mask&~(1<<take);if(remains)group.set(p,remains);else group.delete(p);
        p+=[1,stride,-1,-stride][take];dir=take;
      } while(p!==start);
      if(points.length<3)continue;
      points.push(points[0]);const last=points.length-1,mid=last>>1;
      const keep=points.map((_,i)=>i===0||i===mid||i===last);
      simplify(points,0,mid,keep);simplify(points,mid,last,keep);
      const polygon=points.slice(0,-1).filter((_,i)=>keep[i]);
      if(polygon.length<3)continue;
      d+="M"+polygon.map(([a,b])=>(a/2)+","+(b/2)).join(" ")+"Z";
    }
    if(d)paths.push(["#"+tone.toString(16).padStart(6,"0"),d]);
  }
  return {pin,paths};
}
const output=new URL("./src/game/qa/hotelDelViews.json",import.meta.url);
const data=JSON.stringify(cameras.map(trace))+"\n";
if(process.argv.includes("--check")) {
  if(readFileSync(output,"utf8")!==data)throw new Error("Rebuild the Hotel del exterior plates");
} else writeFileSync(output,data);
