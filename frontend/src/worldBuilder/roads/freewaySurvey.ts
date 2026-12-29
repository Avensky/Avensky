import survey from "./sanDiegoFreeways.json" with { type:"json" };
import { emptyLayout, parseLayout, type LayoutObject, type V3 } from "../document/layoutDocument.ts";
import { terrainPatch } from "../document/terrainGrid.ts";
import { geo } from "../generation/miniSanDiegoProjection.ts";
import { colliderBox } from "../generation/excavation.ts";
import { bayLaneProfiles } from './bayLaneProfiles.ts';
import { generateBayRoad } from "./bayRoadPieces.ts";
import { regionalDimensions, roadProfile } from "./roadProfiles.ts";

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

// The atlas has disconnected survey runs. Resolve a named study by its two
// survey vertices, independent of run order. Never apply a district's section
// to a whole highway, an interchange feeder or a neighboring alignment.
export const freewayStudySites = [
  { profile: "i5Through", route: "5", name: "South Bay through lanes", from: [-117.09158, 32.61821], to: [-117.10687, 32.6577] },
  { profile: "i5Link", route: "5", name: "Palm Avenue connection", from: [-117.0872, 32.58336], to: [-117.09158, 32.61821] },
  { profile: "sr54Through", route: "54", name: "After the merges", from: [-117.0815, 32.65781], to: [-117.04143, 32.67129] },
] as const;
export type FreewayStudySite = typeof freewayStudySites[number]["profile"];

function siteFor(route: CorridorId, profile: FreewayStudySite) {
  const site = freewayStudySites.find(s => s.profile === profile && s.route === route);
  if (!site) throw Error("Choose a section on this corridor.");
  return site;
}

function studyRun(route: CorridorId, profile?: FreewayStudySite) {
  if (profile === undefined) return traces[route].map(chain).sort((a,b)=>b.length-a.length)[0];
  const site = siteFor(route, profile);
  for (const line of traces[route]) {
    const station = ([x, y]: readonly [number, number]) => line.findIndex(([lon, lat]) => x === lon && y === lat);
    const start = station(site.from), end = station(site.to);
    if (start >= 0 && end > start) return chain(line.slice(start, end + 1));
  }
  throw Error("The named stretch no longer matches the survey.");
}

export function studyLaneCount(route: CorridorId, lanes: number | "reviewed", profile?: FreewayStudySite) {
  if (profile !== undefined) siteFor(route, profile);
  if (lanes === "reviewed") {
    if (profile === undefined) throw Error("Choose a named section or set a custom lane count.");
    return 2 * bayLaneProfiles[profile].forward;
  }
  if (!Number.isInteger(lanes) || lanes < 2 || lanes > 8) throw Error("Choose between two and eight total lanes.");
  return lanes;
}

/** Work on one continuous surveyed alignment. A crossing or survey gap cannot become a turn. */
export function sampledStretch(route: CorridorId, fraction: number, profile?: FreewayStudySite) {
  const run = studyRun(route, profile);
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
export function freewayStudy(route: CorridorId, fraction: number, choice: number | "reviewed", elevated: boolean,
  mapId = "mini_san_diego", profile?: FreewayStudySite) {
  const lanes = studyLaneCount(route, choice, profile);
  const section=roadProfile(`section-${elevated?"viaduct":"freeway"}-${lanes}`);
  if(!section)throw Error("Choose between two and eight total lanes");
  const {laneWidth,median,width,pavement}=section, {points}=sampledStretch(route,fraction,profile);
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
  const reviewed = choice === "reviewed" ? profile : undefined;
  const widths = cross.map(() => width);
  const spawnGuides: V3[][] = [];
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
  if (reviewed) {
    // At Palm the three retained lanes meet the outer three mainline lanes.
    // The extra space opens on the median side. Both directions use the same
    // physical stations, in opposite orders, including both shoulder arrays.
    const spec = bayLaneProfiles[reviewed];
    const retained = regionalDimensions(section).shoulder;
    const stations = cross.map((_, i) => {
      const t = i / (cross.length - 1);
      const link = reviewed === "i5Link";
      const outer = spec.shoulder ?? retained + (bayLaneProfiles.i5Through.shoulder - retained) * t;
      const start = spec.forward * spec.laneWidth + retained;
      const paved = link ? start + (spec.width - start) * t : spec.width;
      const inner = Math.max(0, paved - spec.forward * spec.laneWidth - outer);
      widths[i] = median + 2 * paved;
      return { i, paved, inner, outer };
    });
    for (const side of [1, -1] as const) {
      const rows = side === 1 ? stations : [...stations].reverse();
      const piece = generateBayRoad({
        id: `study-${side === 1 ? "forward" : "return"}`,
        profile: reviewed,
        guide: rows.map(({ i, paved }) => offset(i, side * (median + paved) / 2)),
        leftShoulders: rows.map(row => row.inner),
        rightShoulders: rows.map(row => row.outer),
      });
      objects.push(...piece.objects);
      spawnGuides.push(piece.lanes[0].points);
    }
  } else {
    for(const side of [1,-1] as const){
      const count=side>0?Math.ceil(lanes/2):Math.floor(lanes/2);
      for(let i=0;i<count;i++){
        const a=extra+side*(median/2+i*laneWidth),b=a+side*laneWidth;
        ribbon(`lane-${side}-${i}`,`Travel lane ${i+1}`,Math.max(a,b),Math.min(a,b),side);
      }
      const inner=extra+side*(median/2+count*laneWidth),outer=side*width/2;
      ribbon(`shoulder-${side}`,"Paved shoulder",Math.max(inner,outer),Math.min(inner,outer),0);
    }
  }
  ribbon("median-base","Median shoulder",extra+median/2,extra-median/2,0);
  for(let i=1;i<cross.length;i++){
    const edges=(x:number,y:number)=>[offset(i-1,x,y),offset(i,x,y)] as const;
    const [a,b]=edges(extra,pavement);
    beam("barrier-foot-"+i,"concrete-divider",a,b,.84,.29,"#b4ae9e");
    beam("barrier-top-"+i,"concrete-divider",...edges(extra,pavement+.29),.50,.6,"#c4beae");
    if (!reviewed) for(const side of [-1,1]){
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
      const span = Math.max(widths[i - 1], widths[i]);
      beam("deck-"+i,"viaduct-deck",...edges(0,pavement-.67),span,.63,"#a7a79c");
      for(const side of [-1,1])
        beam(`parapet-${i}-${side}`,"concrete-divider",offset(i-1,side*(widths[i-1]/2-.2)),offset(i,side*(widths[i]/2-.2)),.4,.86,"#b2ae9e");
      if(i%2===1)for(const side of [-1,1]){
        const p=offset(i-1,side*widths[i-1]*.24,0);
        objects.push(colliderBox(`support-${side}-${i}`,"viaduct-pier",p,[1.4,pavement-.6,2.05],"#a7a498"));
      }
    }
  }
  const name=corridors.find(c=>c[0]===route)![1];
  const label = profile ? name + " · " + siteFor(route, profile).name : name;
  const spawns=(["red","blue"] as const).map((team,i)=>{
    const side=i?-1:1,k=i?cross.length-2:1, x=extra+side*(median/2+laneWidth/2);
    const p=spawnGuides[i]?.[1] ?? offset(k,x), q=spawnGuides[i]?.[2] ?? offset(k+side,x);
    return {id:"spawn-"+team,team,position:p,yaw:Math.atan2(q[0]-p[0],q[2]-p[2])*180/Math.PI};
  });
  return parseLayout({...emptyLayout(mapId),title:label+" · "+lanes+"-lane "+(elevated?"viaduct":"freeway"),base:"replace",repeat:false,ground:true,objects,spawns});
}
