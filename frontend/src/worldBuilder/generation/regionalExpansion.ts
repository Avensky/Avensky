import { makePieceObject, pieceById, type LayoutObject, type V3 } from "../document/layoutDocument.ts";
import { terrainPatch } from "../document/terrainGrid.ts";
import { crossSections } from "../roads/binationalRoads.ts";
import { colliderBox } from "./excavation.ts";
import { ground, region, waterAt } from "./binationalGeo.ts";

type Path = {id:string; points:V3[]; width:number};
type Run = Path & {name:string; elevated:boolean; surface:"firm"|"sand"|"dirt"};
const distance = (a:V3,b:V3) => Math.hypot(a[0]-b[0],a[2]-b[2]);
const geo = (lon:number,lat:number):V3 => {
  const {x,z}=region.project(lon,lat);
  return [x,Math.max(1.2,ground(x,z)+.42),z];
};

// Quadratic corners inside the control polygon, preserving both road sockets.
function smooth(p:V3[], step:number) {
  const out=[p[0]];
  const lerp=(a:V3,b:V3,t:number)=>a.map((v,i)=>v+(b[i]-v)*t) as V3;
  const append=(b:V3)=>{
    const a=out.at(-1)!, n=Math.ceil(distance(a,b)/step);
    for(let i=1;i<=n;i++)out.push(lerp(a,b,i/n));
  };
  for(let i=1;i<p.length-1;i++){
    const a=lerp(p[i],p[i-1],.32), b=lerp(p[i],p[i+1],.32);
    append(a);
    const n=Math.max(3,Math.ceil((distance(a,p[i])+distance(p[i],b))/step));
    for(let j=1;j<=n;j++)append(lerp(lerp(a,p[i],j/n),lerp(p[i],b,j/n),j/n));
  }
  append(p.at(-1)!);
  return out;
}

function graded(points:V3[], limit:number, crown=0) {
  const station=[0];
  for(let i=1;i<points.length;i++)station.push(station[i-1]+distance(points[i-1],points[i]));
  const length=station.at(-1)!, start=points[0][1], end=points.at(-1)![1];
  if (Math.abs(start-end)>length*limit) throw Error("Road endpoints exceed grade budget");
  for(let i=1;i<points.length-1;i++) {
    const p=points[i], t=station[i]/length;
    const survey=crown ? start+(end-start)*t*t*(3-2*t)+crown*Math.sin(Math.PI*t)**2
      : Math.max(1.2,ground(p[0],p[2])+.42);
    const up=(station[i]-station[i-1])*limit, left=(length-station[i])*limit;
    p[1]=Math.max(end-left,points[i-1][1]-up,Math.min(end+left,points[i-1][1]+up,survey));
  }
  return points;
}

// Game alignments in the existing projected frame. No external map transforms
// or live coordinates are copied from the archived Harbor sandbox.
export function regionalExpansion(existing:Path[]) {
  const find=(id:string)=>existing.find(p=>p.id===id)!;
  const end=(id:string)=>find(id).points.at(-1)!;
  const paths:Run[]=[], objects:LayoutObject[]=[];
  function run(id:string,name:string,p:V3[],width:number,surface:Run["surface"]="firm",rise=0) {
    const points=graded(smooth(p,rise?13:23),surface==="firm"?.10:.16,rise);
    if(id==="north-sand"){
      // Both mouths overlap the I-5 turnaround. Hold its grade through the
      // entire paved width before blending into the descending sand wash.
      for(const point of points){
        const d=distance(point,p[0]);
        if(d>=50)continue;
        const t=Math.min(1,Math.max(0,(d-20)/30));
        const apron=p[0][1]+.012*Math.min(1,d/8);
        point[1]=apron+(point[1]-apron)*t*t*(3-2*t);
      }
    }
    if(surface!=="firm" && points.some(([x,,z])=>waterAt(x,z))) throw Error(id+" meets water");
    paths.push({id,name,points,width,surface,elevated:!!rise});
  }
  const island=geo(-117.1741,32.6903), village=geo(-117.1788,32.6842);
  run("bay-bridge","Harbor Loop · Coronado Bridge",[end("bin-barrio-approach"),
    geo(-117.1378,32.6950),geo(-117.1382,32.6924),geo(-117.1416,32.6917),
    geo(-117.1495,32.6975),geo(-117.1527,32.6985),geo(-117.1563,32.6980),
    geo(-117.1587,32.6959),geo(-117.1609,32.6920),geo(-117.1647,32.6899),
    geo(-117.1691,32.6894),island],13,"firm",16);
  run("bay-village","Coronado · Village Drive",[island,geo(-117.1766,32.6879),village],11);
  run("bay-strand","Silver Strand · Imperial Beach",[village,geo(-117.1795,32.6818),
    geo(-117.1752,32.6795),geo(-117.1677,32.6692),geo(-117.1583,32.6607),
    geo(-117.1481,32.6468),geo(-117.1373,32.6280),geo(-117.1327,32.6114),
    geo(-117.1328,32.5955),geo(-117.1344,32.5871),end("bin-ib-palm")],12);
  // A second island street and two cross streets form a small, closed block.
  const west:V3=[island[0]-111,island[1],island[2]];
  const south:V3=[west[0],village[1],village[2]];
  run("bay-park","Tidelands · Park approach",[island,west],9);
  run("bay-orange","Coronado · Orange Avenue",[west,south],10);
  run("bay-shops","Coronado · Village shops",[south,village],9);

  // Both loops are fictional. Join a route endpoint at its actual pavement
  // height and keep the return mouth independent of the outside bend.
  function trail(id:string, name:string, start:V3, offsets:number[][], surface:"dirt"|"sand") {
    const points=offsets.map(([dx,dz]):V3=>[start[0]+dx,start[1],start[2]+dz]);
    run(id,name,[start,...points,start],7.6,surface);
  }
  trail("tecate-dirt","Tecate · foothill trail",find("3-valle").points[0],
    [[75,3],[161,45],[240,33],[324,92],[367,185],[311,281],[206,293],[151,218],[85,188],[66,86]],"dirt");
  const north=end("i5-4");
  trail("north-sand","North County · sand wash",north,
    [[75,-18],[165,-90],[283,-67],[322,21],[283,134],[229,185],[135,128],[89,55]],"sand");

  for(const path of paths){
    const {points,width,surface,id,name}=path;
    const rows=crossSections(points);
    const offset=(row:typeof rows[number],w:number,y=0):V3=>
      [row.p[0]+row.nx*w,row.p[1]+y,row.p[2]+row.nz*w];
    for(let i=0,part=0;i<rows.length-1;part++){
      let j=i+1,length=distance(points[i],points[j]);
      while(j<rows.length-1 && length+distance(points[j],points[j+1])<355) {
        length+=distance(points[j],points[j+1]);j++;
      }
      const section=rows.slice(i,j+1);
      const road=terrainPatch(id+"-"+part,name,section.map(r=>surface==="firm"?
        [offset(r,width/2),offset(r,-width/2)]:[offset(r,width/2),r.p,offset(r,-width/2)]),
        surface==="firm"?"#474c4d":surface==="sand"?"#d6b47c":"#9b6a43","terrain-grid",surface);
      if(surface==="firm")road.terrain!.traffic="two-way";else road.terrain!.trail=true;
      objects.push(road);
      if(path.elevated)for(const side of [-1,1]){
        const rail=terrainPatch(id+"-parapet-"+side+"-"+part,"Coronado · solid parapet",
          section.map(r=>[offset(r,side*width/2,-.35),offset(r,side*(width/2-.18),1.04)]),
          "#648399","terrain-grid","firm");
        objects.push(rail);
      }
      i=j;
    }
    if(path.elevated) for(let i=5;i<points.length-4;i+=5) {
      const [x,y,z]=points[i];
      if(y<6) continue;
      objects.push(colliderBox("bay-pier-"+i,"bridge-support",[x,-5,z],[2.8,y+4.9,2.8],"#84919c"));
    }
  }
  // A short paved stub puts the barrier past the sand track's turning path.
  const last=find("i5-4").points.at(-2)!, length=distance(last,north);
  const cap:V3=[north[0]+(north[0]-last[0])*26/length,north[1],north[2]+(north[2]-last[2])*26/length];
  const stub={id:"north-end",name:"North County · turnaround",points:[north,cap],width:find("i5-4").width,elevated:false,surface:"firm" as const};
  paths.push(stub);
  const apron=terrainPatch("north-end-0",stub.name,crossSections(stub.points).map(r=>
    [1,-1].map((side):V3=>[r.p[0]+side*r.nx*stub.width/2,r.p[1],r.p[2]+side*r.nz*stub.width/2])),
    "#474c4d","terrain-grid","firm");
  apron.terrain!.traffic="two-way";objects.push(apron);
  // Close only the outbound edge. Leave the lane leading into the trail open.
  for(const [key,atStart] of [["i5-4",false],["1-port",false],["sr905-west",true]] as const){
    const {points,width}=key==="i5-4"?stub:find(key), p=points.at(atStart?0:-1)!, a=points.at(atStart?1:-2)!;
    const yaw=Math.atan2(p[0]-a[0],p[2]-a[2]),dx=Math.sin(yaw),dz=Math.cos(yaw);
    const n=Math.ceil(width/1.96);
    for(let j=0;j<n;j++){
      const across=(j-(n-1)/2)*width/n;
      objects.push(makePieceObject(pieceById("downtown-plastic-barrier")!,"end-"+key+"-"+j,
        "Route ends · turn back",[p[0]+dx*.35+dz*across,p[1]-.06,p[2]+dz*.35-dx*across],yaw*180/Math.PI));
    }
  }
  // Each gridded street supplies its own sloping paint and inbound control.
  // The central intersection already has four physical signal poles.
  for(const path of existing.filter(p=>p.id.startsWith("bin-horton-"))){
    for(const side of [0,1]){
      const a=path.points[side], b=path.points[1-side], length=distance(a,b);
      const dx=(b[0]-a[0])/length,dz=(b[2]-a[2])/length;
      const at=(along:number,lateral:number,up=0):V3=>[a[0]+dx*along+dz*lateral,
        a[1]+(b[1]-a[1])*along/length+up,a[2]+dz*along-dx*lateral];
      const center=find("bin-horton-cross-1-1").points[0];
      if(distance(a,center)>.1) {
        const item=makePieceObject(pieceById("regional-stop")!,path.id+"-stop-"+side,
          "Horton · stop",at(9,6.05,.08),Math.atan2(dx,dz)*180/Math.PI);
        objects.push(item);
      }
      const marks=colliderBox(path.id+"-paint-"+side,"lane-paint",at(length/2,0),[length,Math.max(1,Math.abs(b[1]-a[1])),path.width],
        "#ededdf",-Math.atan2(dz,dx)*180/Math.PI,false);
      marks.parts=[];
      const stripe=(lo:number,hi:number,inner:number,outer:number,color:string)=>{
        const grade=(b[1]-a[1])/length;
        // Local +X points outward from the junction and local +Z to the left.
        marks.parts.push({shape:"box",position:[(lo+hi)/2/length-.5,(grade*((lo+hi-length)/2)+.035)/marks.size[1],-(inner+outer)/2/path.width],
          size:[(hi-lo)/length,.014/marks.size[1],(outer-inner)/path.width],rise:grade*(hi-lo)/marks.size[1],color,solid:false});
      };
      stripe(8.7,9.05,.2,4.95,"#f3f1db");
      for(let k=0;k<6;k++)stripe(6,7.85,-4.65+1.6*k,-3.85+1.6*k,"#efeede");
      stripe(9.4,length-9.4,3.60,4.89,"#3a8976");
      stripe(9.4,length-9.4,3.48,3.60,"#f1eee1");
      objects.push(marks);
    }
  }
  return {paths,objects};
}
