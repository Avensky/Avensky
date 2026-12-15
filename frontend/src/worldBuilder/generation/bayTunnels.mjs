// All coordinates are in the compressed fictional San Diego–Baja world frame.
import {N, glassCoursePoint} from "./glasswaterCourse.mjs";
const WT = "south-bay-tube-";
const RT = "south-bay-glass-run-";
const clearance = 5.3;
const distance = (a,b) => Math.hypot(b[0]-a[0],b[2]-a[2]);
const mix = (a,b,t) => a.map((v,k)=>v+(b[k]-v)*t);

function roadPoint(layout,id,z) {
  const o=layout.objects.find(o=>o.id===id);
  if(!o?.terrain || o.terrain.columns!==2 || o.yaw!==0) throw Error("Missing road socket "+id);
  const p=o.terrain.points, at=i=>p[i].map((v,k)=>o.position[k]+(v+p[i+1][k])*.5*o.size[k]);
  // Regional roads only allow GPS turns at a physical row socket.
  let best=at(2);
  for(let i=2;i+3<p.length;i+=2){
    const point=at(i);if(Math.abs(point[2]-z)<Math.abs(best[2]-z))best=point;
  }
  if(Math.abs(best[2]-z)>22)throw Error("Road no longer reaches bay tunnel socket "+id);
  return best;
}

function slab(id,name,piece,a,b,width,height,base,overlap=0) {
  const length=distance(a,b), delta=b[1]-a[1], span=length+overlap;
  const ySize=Math.max(height,Math.abs(delta)*span/length/3.8,.1), rise=delta*span/length/ySize;
  return {id,name,piece,position:[(a[0]+b[0])/2,(a[1]+b[1])/2+base,(a[2]+b[2])/2],
    size:[span,ySize,width],yaw:-Math.atan2(b[2]-a[2],b[0]-a[0])*180/Math.PI,
    color:piece==="excavated-road"?"#4e565c":"#70838a",locked:false,solid:true,
    parts:[{shape:"box",position:[0,height/(2*ySize),0],size:[1,height/ySize,1],solid:true,...(rise?{rise}:{})}]};
}

function buildSpan(objects,key,name,i,a,b,width,closed,glass,overlap) {
  // A short chord overlap closes the outside of each bend. Extend the slope
  // through it so a front wheel never encounters a square step at the joint.
  const road=slab(key+"road-"+i,name,"excavated-road",a,b,width,.45,-.45,overlap);
  objects.push(road);
  if(!closed)return;
  const roof=slab(key+"roof-"+i,name+" · roof","excavated-tunnel-roof",a,b,width+.8,.40,clearance,overlap+.4);
  objects.push(roof);
  const side=slab(key+"walls-"+i,name+" · walls",glass?"breakaway-glass":"excavated-retaining-wall",
    a,b,width+.8,clearance,0,overlap+.4);
  side.color=glass?"#91d5db":"#829293";
  side.parts=[-1,1].map(sign=>({...side.parts[0],position:[0,.5,sign*(width/2+.1)/(width+.8)],
    size:[1,1,.4/(width+.8)]}));
  objects.push(side);
}

// The public road is bored below the bed. The event climbs over its own glass
// viewing gallery and returns to the start without using the public tunnel.
export function applyBayTunnels(layout) {
  if(layout.objects.some(o=>o.id.startsWith(WT)||o.id.startsWith(RT)))throw Error("Bay tunnels already installed");
  const west=roadPoint(layout,"bay-strand-0",612),east=roadPoint(layout,"south-bay-street-22-0-36",612);
  const length=east[0]-west[0], points=[];
  for(let i=0;i<=24;i++){
    const u=i/24, p=mix(west,east,u);
    // Flat sockets extend beyond the intersecting street's width.
    const t=Math.max(0,Math.min(1,(Math.min(u,1-u)-.032)/.405)), smooth=t*t*(3-2*t);
    p[1]=(u<.5?west[1]:east[1])*(1-smooth)-14*smooth;
    points.push(p);
  }
  if(length<550)throw Error("Bay tunnel approach is too short for a gradual grade");
  for(let i=0;i<points.length-1;i++)buildSpan(layout.objects,WT,"Strand – National City",i,points[i],points[i+1],10.8,
    Math.min(points[i][1],points[i+1][1])<.8,false,.28);
  const course=Array.from({length:N},(_,i)=>glassCoursePoint(i));
  for(let i=0;i<N;i++){
    const a=course[i],b=course[(i+1)%N];
    buildSpan(layout.objects,RT,"Glasswater over–under",i,a,b,8.4,Math.min(a[1],b[1])<.9,true,1.6);
  }
  const start=course[36], feeder=roadPoint(layout,"bay-strand-0",start[2]);
  layout.objects.push(slab(RT+"access","Silver Strand · race access","excavated-road",
    feeder,start,8.4,.45,-.45,.28));
  excavate(layout,points,course,feeder,start);
  return {publicRoad:points,course};
}

function clipPolygon(poly,axis,bound,increasing) {
  const result=[];
  for(let i=0;i<poly.length;i++){
    const a=poly[i],b=poly[(i+1)%poly.length],u=(a[axis]-bound)*increasing,v=(b[axis]-bound)*increasing;
    if(u>=0)result.push(a);
    if((u<0)!==(v<0))result.push(mix(a,b,u/(u-v)));
  }
  return result;
}
function cutRect(poly,rect) {
  for(const [axis,bound,side] of [[0,rect[0],1],[0,rect[1],-1],[2,rect[2],1],[2,rect[3],-1]])
    poly=clipPolygon(poly,axis,bound,side);
  return poly;
}
function area(poly) {
  return Math.abs(poly.reduce((a,p,i)=>{const q=poly[(i+1)%poly.length];return a+p[0]*q[2]-q[0]*p[2]},0))*.5;
}
// Retain the original terrain owner, rows and outside edges. Only insert
// samples into large affected grid cells before lowering their intersecting
// vertices. Adjacent tiles retain identical intersections on shared edges.
function excavate(layout,publicRoad,course,feeder,start){
  const cuts=[];
  function cut(a,b,half,glass){
    const dx=b[0]-a[0],dz=b[2]-a[2],len=Math.hypot(dx,dz),grade=(b[1]-a[1])/len;
    cuts.push({rect:[Math.min(a[0],b[0])-half,Math.max(a[0],b[0])+half,Math.min(a[2],b[2])-half,Math.max(a[2],b[2])+half],
      lower(tri){
        const local=tri.map(p=>{const x=p[0]-a[0],z=p[2]-a[2];return [(dx*x+dz*z)/len,p[1],(-dz*x+dx*z)/len]});
        const poly=cutRect(local,[-.85,len+.85,-half,half]);
        if(poly.length<3||area(poly)<.001)return Infinity;
        const gap=poly.map(([u,y])=>y-a[1]-grade*u);
        if(Math.max(...gap)<-.18||(!glass&&Math.min(...gap)>clearance+1.2))return Infinity;
        return Math.min(...poly.map(([u])=>a[1]+u*grade))-(glass?2.4:.35);
      }});
  }
  for(let i=1;i<publicRoad.length;i++)cut(publicRoad[i-1],publicRoad[i],6.1,false);
  for(let i=0;i<N;i++)cut(course[i],course[(i+1)%N],course[i][1]<-4?18:5.3,true);
  cut(feeder,start,4.8,false);
  for(const o of layout.objects){
    if(!o.terrain||!["grass","sand","dirt"].includes(o.terrain.surface)||o.terrain.trail||o.yaw!==0)continue;
    // The shoreward portals depart level at the Strand. Its raised finished
    // crown sits below the floor through these sockets; preserve its slope.
    if(o.id.startsWith("south-bay-coast-strand-"))continue;
    const box=[o.position[0]-o.size[0]/2,o.position[0]+o.size[0]/2,o.position[2]-o.size[2]/2,o.position[2]+o.size[2]/2];
    const visible=cuts.filter(c=>overlaps(c.rect,box));
    if(!visible.length)continue;
    const cols=o.terrain.columns,world=o.terrain.points.map(p=>p.map((v,k)=>o.position[k]+v*o.size[k]));
    function targets(verts,c){
      const result=verts.map(p=>p[1]);let touched=false;
      for(let j=0;j+c<verts.length;j++){
        if((j+1)%c===0)continue;
        for(const ids of [[j,j+c,j+1],[j+1,j+c,j+c+1]]){
          const ps=ids.map(i=>verts[i]),rect=[Math.min(...ps.map(p=>p[0])),Math.max(...ps.map(p=>p[0])),Math.min(...ps.map(p=>p[2])),Math.max(...ps.map(p=>p[2]))];
          for(const cut of visible)if(overlaps(cut.rect,rect)){
            const y=cut.lower(ps);for(const i of ids)if(result[i]>y){result[i]=y;touched=true}
          }
        }
      }return touched?result:null;
    }
    if(!targets(world,cols))continue;
    // Subdivide only sparse owner axes; detailed nearshore tiles already have
    // enough resolution. Long bordering triangles stay continuous in X/Z.
    const rows=world.length/cols;
    const fractions=(count,edge)=>{const out=[];for(let i=0;i<count-1;i++){
      const n=Math.min(2,Math.max(1,Math.ceil(edge(i)/55)));
      for(let k=0;k<n;k++)out.push(i+k/n);
    }out.push(count-1);return out};
    const xx=fractions(cols,i=>distance(world[i],world[i+1]));
    const zz=fractions(rows,i=>distance(world[i*cols],world[(i+1)*cols]));
    const canSplit=xx.length<=64&&xx.length*zz.length<=4096;
    let verts=world,c=cols;
    if(canSplit&&(xx.length!==cols||zz.length!==rows)){
      c=xx.length;verts=[];
      for(const v of zz)for(const u of xx){
        const j=Math.min(rows-2,Math.floor(v)),i=Math.min(cols-2,Math.floor(u)),x=u-i,z=v-j,k=j*cols+i;
        const a=world[k],b=world[k+1],d=world[k+cols],e=world[k+cols+1];
        verts.push(a.map((n,k)=>x+z<=1?n+x*(b[k]-n)+z*(d[k]-n):e[k]+(1-x)*(d[k]-e[k])+(1-z)*(b[k]-e[k])));
      }
    }
    let y=targets(verts,c);if(!y)continue;
    // Bringing one border vertex down can move the neighboring triangle
    // from solid cover into the bore. Recheck until the floor is clear.
    // Each affected vertex can take only the finitely many slab-floor minima
    // at its incident fixed-XZ faces. Heights only fall, so this converges.
    for(;;){
      const after=targets(verts.map((p,i)=>[p[0],y[i],p[2]]),c);
      if(!after)break;y=after;
    }
    const low=Math.min(...y),span=Math.max(.02,Math.max(...y)-low);
    o.position=[o.position[0],low,o.position[2]];o.size=[o.size[0],span,o.size[2]];
    o.terrain={...o.terrain,columns:c,points:verts.map((p,i)=>[(p[0]-o.position[0])/o.size[0],(y[i]-low)/span,(p[2]-o.position[2])/o.size[2]].map(v=>+v.toFixed(7)))};
  }
}
function overlaps(a,b){return a[0]<=b[1]&&b[0]<=a[1]&&a[2]<=b[3]&&b[2]<=a[3]}
