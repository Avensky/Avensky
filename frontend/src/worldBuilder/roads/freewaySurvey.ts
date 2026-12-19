import survey from "./sanDiegoFreeways.json" with { type:"json" };
import { emptyLayout, parseLayout, type LayoutObject, type V3 } from "../document/layoutDocument.ts";
import { terrainPatch } from "../document/terrainGrid.ts";
import { geo } from "../generation/miniSanDiegoProjection.ts";
import { colliderBox } from "../generation/excavation.ts";
import { roadProfile } from "./roadProfiles.ts";

// Flat freeway divider section, measured from the pavement to the foot.
export const dividerFootWidth = .84;
export function flatConcreteDivider(id: string, a: V3, b: V3): LayoutObject[] {
  const x=(a[0]+b[0])/2, z=(a[2]+b[2])/2;
  const length=Math.hypot(b[0]-a[0],b[2]-a[2]);
  const yaw=Math.atan2(b[0]-a[0],b[2]-a[2])*180/Math.PI;
  return [
    colliderBox("barrier-foot-"+id,"concrete-divider",[x,a[1],z],[dividerFootWidth,.29,length],"#b4ae9e",yaw),
    colliderBox("barrier-top-"+id,"concrete-divider",[x,a[1]+.29,z],[.50,.6,length],"#c4beae",yaw),
  ];
}

export const corridors = [
  ["5","I-5","Coastal north–south spine"],["805","I-805","Inland north–south spine"],
  ["8","I-8","Ocean Beach through Mission Valley and east"],["15","I-15","Inland corridor toward North County"],
  ["52","SR 52","La Jolla east to Santee"],["56","SR 56","Carmel Valley to I-15"],
  ["163","SR 163","Downtown through Balboa Park and Mission Valley"],["94","SR 94","Downtown east toward the foothills"],
  ["54","SR 54","South Bay cross-town route"],["125","SR 125","Eastern north–south route"],
  ["905","SR 905","South Bay east toward Otay Mesa"],
] as const;
export type CorridorId = typeof corridors[number][0];
export const traces=survey.routes;
export const surveyBounds=survey.bounds;
type Point={x:number;z:number};
const gap=(a:Point,b:Point)=>Math.hypot(a.x-b.x,a.z-b.z);
function chain(line:number[][]) {
  const points=line.map(([lon,lat])=>geo(lon,lat)), distances=[0];
  for(let i=1;i<points.length;i++)distances.push(distances[i-1]+gap(points[i-1],points[i]));
  return {points,distances,length:distances.at(-1)!};
}

/** Work on one continuous surveyed alignment. A crossing or survey gap cannot become a turn. */
export function sampledStretch(route:CorridorId,fraction:number) {
  const run=traces[route].map(chain).sort((a,b)=>b.length-a.length)[0];
  const length=Math.min(280,run.length),start=(run.length-length)*Math.max(0,Math.min(1,fraction));
  const end=start+length;
  function at(d:number) {
    let i=1;
    while(i<run.points.length-1 && d>run.distances[i])i++;
    const t=(d-run.distances[i-1])/(run.distances[i]-run.distances[i-1]),a=run.points[i-1],b=run.points[i];
    return {x:a.x+t*(b.x-a.x),z:a.z+t*(b.z-a.z)};
  }
  // Real highways turn gradually. A simplified survey vertex can be a hard
  // corner only centimetres from the selected end. If that vertex becomes a
  // deck cross section, the inside wheel lane can fold back across itself.
  // Fair the reference line over a short symmetric window, then sweep at
  // uniform chainage so changing the selected reach does not leave slivers.
  const count=Math.ceil(length/10);
  const points=Array.from({length:count+1},(_,i)=>{
    const d=start+(end-start)*i/count, window=Math.min(16,d,run.length-d);
    const a=at(d-window), center=at(d), b=at(d+window);
    return {x:(a.x+2*center.x+b.x)/4,z:(a.z+2*center.z+b.z)/4};
  });
  return {length,points};
}

/** A standalone editable road study. Positions follow the compressed horizontal survey.
 * The deck is level so lane count and structure can be authored independently of topography. */
export function freewayStudy(route:CorridorId,fraction:number,lanes:number,elevated:boolean,mapId="mini_san_diego") {
  const section=roadProfile(`section-${elevated?"viaduct":"freeway"}-${lanes}`);
  if(!section)throw Error("Choose between two and eight total lanes");
  const {laneWidth,median,width,pavement}=section, {points}=sampledStretch(route,fraction);
  const origin=points[0], objects:LayoutObject[]=[];
  const headings=points.slice(1).map((b,i)=>{const a=points[i],d=gap(a,b);return {x:-(b.z-a.z)/d,z:(b.x-a.x)/d};});
  const cross=points.map((p,i)=>{
    const a=headings[Math.max(0,i-1)],b=headings[Math.min(i,headings.length-1)];
    const denominator=1+a.x*b.x+a.z*b.z;
    return {x:p.x-origin.x,z:p.z-origin.z,nx:(a.x+b.x)/denominator,nz:(a.z+b.z)/denominator};
  });
  function offset(i:number,x:number,y=pavement):V3 {
    const p=cross[i];return [p.x+x*p.nx,y,p.z+x*p.nz];
  }
  const extra=lanes%2?-laneWidth/2:0;
  function ribbon(id:string,label:string,right:number,left:number,traffic:0|1|-1) {
    const rows=cross.map((_,i)=>[offset(i,right),offset(i,left)]);
    if(traffic===-1)rows.reverse().forEach(row=>row.reverse());
    const item=terrainPatch(id,label,rows,"#45494a","terrain-grid","firm");
    item.terrain!.traffic=traffic?"one-way":"apron";
    objects.push(item);
  }
  function beam(id:string,piece:string,a:V3,b:V3,w:number,h:number,color:string,solid=true) {
    const length=Math.hypot(a[0]-b[0],a[2]-b[2]);
    const angle=Math.atan2(b[0]-a[0],b[2]-a[2])*180/Math.PI;
    objects.push(colliderBox(id,piece,[(a[0]+b[0])/2,a[1],(a[2]+b[2])/2],[w,h,length],color,angle,solid));
  }
  for(const side of [1,-1] as const){
    const count=side>0?Math.ceil(lanes/2):Math.floor(lanes/2);
    for(let i=0;i<count;i++){
      const a=extra+side*(median/2+i*laneWidth),b=a+side*laneWidth;
      ribbon(`lane-${side}-${i}`,`Travel lane ${i+1}`,Math.max(a,b),Math.min(a,b),side);
    }
    const inner=extra+side*(median/2+count*laneWidth),outer=side*width/2;
    ribbon(`shoulder-${side}`,"Paved shoulder",Math.max(inner,outer),Math.min(inner,outer),0);
  }
  ribbon("median-base","Median shoulder",extra+median/2,extra-median/2,0);
  for(let i=1;i<cross.length;i++){
    const edges=(x:number,y:number)=>[offset(i-1,x,y),offset(i,x,y)] as const;
    const [a,b]=edges(extra,pavement);
    objects.push(...flatConcreteDivider(String(i),a,b));
    for(const side of [-1,1]){
      const count=side>0?Math.ceil(lanes/2):Math.floor(lanes/2);
      for(const [k,x] of [extra+side*(median/2-.12),side*(width/2-section.shoulder+.12)].entries())
        beam(`edge-${i}-${side}-${k}`,"lane-paint",...edges(x,pavement+.012),.13,.025,k?"#eceae0":"#e4be56",false);
      for(let j=1;j<count;j++){
        const [u,v]=edges(extra+side*(median/2+laneWidth*j),pavement+.014);
        const d=Math.hypot(v[0]-u[0],v[2]-u[2]);
        const sample=(t:number):V3=>[u[0]+(v[0]-u[0])*t,u[1],u[2]+(v[2]-u[2])*t];
        for(let k=1;k<d-.5;k+=9)
          beam(`dash-${i}-${side}-${j}-${k}`,"lane-paint",sample(k/d),sample(Math.min(d,k+3)/d),.13,.025,"#eceae0",false);
      }
    }
    if(elevated) {
      beam("deck-"+i,"viaduct-deck",...edges(0,pavement-.67),width,.63,"#a7a79c");
      for(const side of [-1,1])
        beam(`parapet-${i}-${side}`,"concrete-divider",...edges(side*(width/2-.2),pavement),.4,.86,"#b2ae9e");
      if(i%2===1)for(const side of [-1,1]){
        const p=offset(i-1,side*width*.24,0);
        objects.push(colliderBox(`support-${side}-${i}`,"viaduct-pier",p,[1.4,pavement-.6,2.05],"#a7a498"));
      }
    }
  }
  const name=corridors.find(c=>c[0]===route)![1];
  const spawns=(["red","blue"] as const).map((team,i)=>{
    const side=i?-1:1,k=i?cross.length-2:1, x=extra+side*(median/2+laneWidth/2);
    const p=offset(k,x),q=offset(k+side,x);
    return {id:"spawn-"+team,team,position:p,yaw:Math.atan2(q[0]-p[0],q[2]-p[2])*180/Math.PI};
  });
  return parseLayout({...emptyLayout(mapId),title:name+" · "+lanes+"-lane "+(elevated?"viaduct":"freeway"),base:"replace",repeat:false,ground:true,objects,spawns});
}
