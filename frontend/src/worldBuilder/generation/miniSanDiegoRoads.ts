import type { LayoutObject, V3 } from "../document/layoutDocument.ts";
import type { LayoutSpawn } from "../document/spawnDocument.ts";
import { fitBendJoints } from "./bendJoints.ts";
import { colliderBox } from "./excavation.ts";
import { makeDeck } from "./geographicRoadDeck.ts";
import { missionValleyStreetEnds } from "./turningStreets.ts";
import { taperThroughShoulders, taperRampEdges, goreHatching } from "./freewayGores.ts";
import { freewayDiamond } from "./freewayInterchange.ts";
import { installFreewayPaint } from "./freewayPaint.ts";
import { geo, ground } from "./miniSanDiegoGeo.ts";
import { roadEdges } from "./roadEdges.ts";

// Named sockets are shared by the surface, lane graph, parcels and garage.
// The geographic controls follow the bay and valley corridors; the streets,
// carriageway widths and racing turns are authored for the compressed world.
type LonLat = [number, number];
const pins = {
  midway: [-117.17295,32.7139], plaza: [-117.1673,32.7128], market: [-117.1613,32.7120],
  quay: [-117.1652,32.7065], south: [-117.1582,32.7049], east: [-117.1495,32.6975],
  broadway: [-117.1730,32.7169], civic: [-117.1668,32.7177], library: [-117.1608,32.7170],
  littleItaly: [-117.1724,32.7235], cedar: [-117.1660,32.7233], balboa: [-117.1599,32.7230],
  park: [-117.1556,32.7240], garageTurn: [-117.1610,32.7150], garage: [-117.1568,32.7150],
  airportFork: [-117.1977,32.73015], airport: [-117.1980,32.7312], loma: [-117.2187,32.7353],
  channelEast: [-117.2077,32.7329], channelWest: [-117.2132,32.7382],
  missionSouth: [-117.2277,32.7557], missionNorth: [-117.2285,32.7643],
  soledad: [-117.2512,32.8392], shores: [-117.2544,32.8550],
  scenicFork: [-117.2410,32.8891], gliderport: [-117.25044,32.8896],
  sorrento: [-117.2114,32.9064], penasquitos: [-117.1208,32.9360],
  coronado: [-117.1741,32.6903], village: [-117.1788,32.6842],
} satisfies Record<string,LonLat>;
type Pin = keyof typeof pins;
type Control = Pin | LonLat;
type Kind = "street" | "arterial" | "hill" | "bridge" | "freeway";
type Alignment = {id:string;name:string;kind:Kind;downhill?:boolean;line:Control[]};
const alignments: Alignment[] = [
  {id:"city-embarcadero",name:"Embarcadero · museum quay",kind:"street",line:["quay",[-117.1689,32.7085],"midway","broadway",[-117.1726,32.7200],"littleItaly"]},
  {id:"city-market",name:"Market Street",kind:"street",line:["midway","plaza","market"]},
  {id:"city-broadway",name:"Broadway",kind:"street",line:["broadway","civic","library"]},
  {id:"city-cedar",name:"Cedar Street",kind:"street",line:["littleItaly","cedar","balboa"]},
  {id:"city-park",name:"Park Terrace",kind:"street",line:["balboa","park"]},
  {id:"city-union",name:"Union Street",kind:"street",line:["plaza","civic","cedar"]},
  {id:"city-east-village",name:"East Village Avenue",kind:"street",line:["south","market","garageTurn","library","balboa"]},
  {id:"city-garage",name:"Civic Garage Approach",kind:"street",line:["garageTurn","garage"]},
  {id:"city-ballpark",name:"Ballpark Boulevard",kind:"street",line:["quay","south",[-117.1548,32.7043],[-117.1510,32.7010],"east"]},
  {id:"harbor",name:"North Harbor Drive",kind:"arterial",line:["littleItaly",[-117.1730,32.7263],[-117.1768,32.7285],[-117.1824,32.7292],[-117.1908,32.7293],"airportFork",[-117.2043,32.7309],"channelEast"]},
  {id:"channel",name:"Harbor Channel Overpass",kind:"bridge",line:["channelEast",[-117.2104,32.7361],"channelWest"]},
  {id:"loma",name:"Point Loma Harbor Approach",kind:"arterial",line:["channelWest",[-117.2160,32.7378],"loma"]},
  {id:"terminal",name:"Lindbergh Terminal Drive",kind:"street",line:["airportFork",[-117.1980,32.73065],"airport"]},
  {id:"mission",name:"Point Loma Parkway",kind:"arterial",line:["loma",[-117.2239,32.7383],[-117.2272,32.7449],[-117.2315,32.7482],[-117.2317,32.7514],"missionSouth"]},
  {id:"river",name:"San Diego River Crossing",kind:"bridge",line:["missionSouth",[-117.2273,32.7614],"missionNorth"]},
  {id:"foothills",name:"Mission Bay · Soledad Mountain Road",kind:"hill",line:["missionNorth",[-117.2234,32.7638],[-117.2168,32.7628],[-117.2108,32.7658],[-117.2057,32.7735],[-117.2038,32.7856],[-117.2066,32.7952],[-117.2182,32.8005],[-117.2306,32.8023],[-117.2399,32.8019],[-117.2406,32.8092],[-117.2348,32.8145],[-117.2356,32.8225],[-117.2449,32.8298],[-117.2455,32.8350],"soledad"]},
  {id:"summit",downhill:true,name:"La Jolla Summit Descent",kind:"hill",line:["soledad",[-117.2567,32.8406],[-117.2606,32.8420],[-117.2614,32.8435],[-117.2590,32.8440],[-117.2524,32.8443],[-117.2461,32.8441],[-117.2412,32.8450],[-117.2406,32.8465],[-117.2428,32.8472],[-117.2488,32.8473],[-117.2554,32.8477],[-117.2591,32.8486],[-117.2597,32.8500],[-117.2578,32.8509],[-117.2527,32.8510],[-117.2517,32.8525],"shores"]},
  {id:"torrey",name:"Shores · Torrey Pines",kind:"arterial",line:["shores",[-117.2520,32.8591],[-117.2492,32.8642],[-117.2422,32.8675],[-117.2397,32.8732],[-117.2411,32.8839],"scenicFork",[-117.2370,32.8919],[-117.2267,32.9000],[-117.2203,32.9022],"sorrento"]},
  {id:"torrey-scenic",name:"Torrey Pines Scenic Drive · Gliderport",kind:"street",line:["scenicFork",[-117.2440,32.88905],[-117.2475,32.88933],"gliderport"]},
  {id:"valley",name:"Los Peñasquitos Valley Run",kind:"hill",line:["sorrento",[-117.2055,32.9040],[-117.1979,32.9045],[-117.1887,32.9079],[-117.1798,32.9074],[-117.1715,32.9114],[-117.1651,32.9131],[-117.1582,32.9158],[-117.1512,32.9155],[-117.1435,32.9210],[-117.1370,32.9226],[-117.1324,32.9291],"penasquitos"]},
  {id:"inland",name:"Inland Expressway",kind:"freeway",line:["penasquitos",[-117.1117,32.9323],[-117.1130,32.9228],[-117.1192,32.9145],[-117.1194,32.8987],[-117.1155,32.8865],[-117.1159,32.8630],[-117.1235,32.8442],[-117.1321,32.8339],[-117.1346,32.8191],[-117.1453,32.8057],[-117.1519,32.7873],[-117.1575,32.7740],[-117.1612,32.7655],[-117.1618,32.7540],[-117.1584,32.7445],[-117.1571,32.7329],"balboa"]},
  {id:"coast-link",name:"Rose Canyon Connector",kind:"freeway",line:["balboa",[-117.1674,32.7296],[-117.1810,32.7392],[-117.1935,32.7483],[-117.2010,32.7604],[-117.1972,32.7740],[-117.1998,32.7851],[-117.1979,32.7953],[-117.2020,32.8058],[-117.2060,32.8206],[-117.2214,32.8398],[-117.2296,32.8528],[-117.2289,32.8625],[-117.2234,32.8730],[-117.2188,32.8892],"sorrento"]},
  {id:"coronado",name:"Coronado Bay Bridge",kind:"bridge",line:["east",[-117.1527,32.6985],[-117.1563,32.6980],[-117.1587,32.6959],[-117.1609,32.6920],[-117.1647,32.6899],[-117.1691,32.6894],"coronado"]},
  {id:"island",name:"Coronado Village Drive",kind:"street",line:["coronado",[-117.1766,32.6879],"village"]},
  {id:"strand",name:"Glorietta Bay Promenade",kind:"arterial",line:["village",[-117.1805,32.6831],[-117.1805,32.6820],[-117.1777,32.6818],[-117.1735,32.6835],[-117.1726,32.6867],"coronado"]},
];

const radians = Math.PI / 180;
const distance = (a:V3,b:V3) => Math.hypot(b[0]-a[0],b[2]-a[2]);
const mix = (a:number,b:number,t:number) => a+(b-a)*t;
const smooth = (t:number) => t*t*(3-2*t);
const roadWidth: Record<Kind,number> = {street:9,arterial:12,hill:9,bridge:13,freeway:15};
export type SanDiegoRoadPath = {id:string;name:string;points:V3[];width:number;elevated:boolean};

function locate(control:Control):V3 {
  const [lon,lat]=typeof control==="string" ? pins[control] : control;
  const {x,z}=geo(lon,lat);
  return [x,Math.max(.9,ground(x,z)+.24),z];
}

// Cubic Hermite tangents are measured in metres, so a short island street
// cannot overshoot just because the previous approach is long. Subdivide on
// both chord error and length to preserve curvature and sample local grades.
function survey(route:Alignment) {
  const controls=route.line.map(locate), points:V3[]=[controls[0]];
  const named: [Pin,number][]=[];
  for (let i=0;i<controls.length;i++) {
    const marker=route.line[i];
    if (typeof marker==="string") named.push([marker,points.length-1]);
    if (i===controls.length-1) break;
    const a=controls[i], b=controls[i+1], prev=controls[i-1]??a, next=controls[i+2]??b;
    const span=distance(a,b), before=distance(prev,b), after=distance(a,next);
    const point=(t:number):V3=>{
      const k=smooth(t), u=t*(1-t)**2*span/before, v=t*t*(t-1)*span/after;
      const x=mix(a[0],b[0],k)+u*(b[0]-prev[0])+v*(next[0]-a[0]);
      const z=mix(a[2],b[2],k)+u*(b[2]-prev[2])+v*(next[2]-a[2]);
      return [x,Math.max(.9,ground(x,z)+.24),z];
    };
    function sample(start:V3,end:V3,lo:number,hi:number) {
      const mid=point((lo+hi)/2),q=point((3*lo+hi)/4),e=point((lo+3*hi)/4);
      const error=(p:V3,t:number)=>Math.hypot(p[0]-mix(start[0],end[0],t),p[2]-mix(start[2],end[2],t));
      if (distance(start,end)>44 || Math.max(error(mid,.5),error(q,.25),error(e,.75))>.36) {
        sample(start,mid,lo,(lo+hi)/2); sample(mid,end,(lo+hi)/2,hi);
      } else points.push(end);
    }
    sample(a,b,0,1);
  }
  const stations=[0];
  for (let i=1;i<points.length;i++) stations.push(stations[i-1]+distance(points[i-1],points[i]));
  const length=stations.at(-1)!;
  if (route.kind==="bridge") {
    const a=points[0][1], b=points.at(-1)![1], rise=route.id==="coronado"?17:3.8;
    for (const [i,p] of points.entries()) {
      const t=stations[i]/length;
      p[1]=mix(a,b,smooth(t))+rise*Math.sin(Math.PI*t)**2;
    }
  }
  return {id:"sd-"+route.id,name:route.name,kind:route.kind,downhill:route.downhill,points,named,stations,
    width:roadWidth[route.kind]/Math.cos(Math.PI/6)+2,elevated:route.kind==="bridge"};
}

export function nearestSanDiegoRoad(paths:SanDiegoRoadPath[],x:number,z:number) {
  let distanceSq=Infinity, point:V3=[0,0,0], path=paths[0];
  for (const candidate of paths) for (let i=1;i<candidate.points.length;i++) {
    const a=candidate.points[i-1], b=candidate.points[i], dx=b[0]-a[0], dz=b[2]-a[2];
    const t=Math.max(0,Math.min(1,((x-a[0])*dx+(z-a[2])*dz)/(dx*dx+dz*dz)));
    const u=mix(a[0],b[0],t),v=mix(a[2],b[2],t), d=(x-u)**2+(z-v)**2;
    if (d<distanceSq) {distanceSq=d;point=[u,mix(a[1],b[1],t),v];path=candidate;}
  }
  return {distance:Math.sqrt(distanceSq),point,width:path.width,path};
}

type Survey = ReturnType<typeof survey>;

// For two carriageways meeting obliquely, their outer shoulders still overlap
// some distance past the socket. Hold both approaches at the same elevation
// until the entire overlap plus a vehicle overhang has cleared.
function junctionLandings(routes:Survey[]) {
  const arms=new Map<Pin,{x:number;z:number;half:number}[]>();
  for (const route of routes) for (const [pin,i] of route.named) {
    const at=route.points[i], list=arms.get(pin)??[];
    for (const next of [route.points[i-1],route.points[i+1]]) if (next) {
      const length=distance(at,next);
      if (!(length>1e-6)) throw Error("Zero-length road approach at "+pin+" on "+route.id);
      list.push({x:(next[0]-at[0])/length,z:(next[2]-at[2])/length,half:route.width/2});
    }
    arms.set(pin,list);
  }
  const landings=new Map<Pin,number>([["garage",11]]);
  for (const [pin,list] of arms) {
    if (list.length<2) continue;
    let reach=list.length>2 ? 11 : 0;
    for (let i=0;i<list.length;i++) for (const b of list.slice(i+1)) {
      const a=list[i],cos=a.x*b.x+a.z*b.z,sin=Math.abs(a.x*b.z-a.z*b.x);
      if (cos>0 && sin<1e-5) throw Error("Coincident road approaches at "+pin);
      const overlap=cos<=0 ? Math.max(a.half,b.half) :
        Math.max(a.half+b.half*cos,b.half+a.half*cos)/sin;
      reach=Math.max(reach,overlap+2.4);
    }
    landings.set(pin,Math.ceil(reach));
  }
  return landings;
}

function levelApproaches(route:Survey,landings:Map<Pin,number>,junctions:Record<Pin,V3>) {
  const targets=route.named.filter(([pin])=>landings.has(pin)).map(([pin,i])=>({station:route.stations[i],pin,reach:landings.get(pin)!}));
  if (!targets.length) return;
  const length=route.stations.at(-1)!;
  const stations=Array.from(new Set([...route.stations,...targets.flatMap(({station,reach})=>
    [-reach-14,-reach,reach,reach+14].map(d=>station+d).filter(d=>d>0 && d<length && route.stations.every(v=>Math.abs(v-d)>2))
  )])).sort((a,b)=>a-b);
  const old=route.points, oldStations=route.stations;
  const points=stations.map(station=>{
    const exact=oldStations.indexOf(station);
    let point:V3;
    if (exact>=0) point=[...old[exact]];
    else {
      const i=oldStations.findIndex(s=>s>station),a=old[i-1],b=old[i],t=(station-oldStations[i-1])/(oldStations[i]-oldStations[i-1]);
      point=[mix(a[0],b[0],t),mix(a[1],b[1],t),mix(a[2],b[2],t)];
    }
    const nearest=targets.reduce((best,candidate)=>Math.abs(candidate.station-station)<Math.abs(best.station-station)?candidate:best);
    const t=Math.min(1,Math.max(0,(Math.abs(nearest.station-station)-nearest.reach)/23));
    point[1]=mix(junctions[nearest.pin][1],point[1],smooth(t));
    return point;
  });
  route.named=route.named.map(([name,i])=>[name,stations.indexOf(oldStations[i])]);
  route.points=points;route.stations=stations;
}
// A shallow depression in the surveyed hillside can make a downhill hairpin
// pitch up and down through a near-reversal. Grade that short platform to the
// exit crest; the adjacent straights absorb the descent. Keep real climbs and
// every shared junction elevation intact.
function fitHairpinLandings({points,named}:Survey) {
  for (let crest=1;crest<points.length-1;crest++) {
    const top=points[crest][1];
    if (points[crest-1][1]>=top || points[crest+1][1]>top) continue;
    let low=crest-1;
    while (low>0 && points[low-1][1]<=points[low][1]) low--;
    if (top-points[low][1]>2) continue;
    let entry=low;
    while (entry>0 && points[entry-1][1]<top) entry--;
    if (!entry || named.some(([,i])=>i>=entry && i<crest)) continue;
    const a=points[entry-1], b=points[entry], c=points[crest], d=points[crest+1];
    if ((b[0]-a[0])*(d[0]-c[0])+(b[2]-a[2])*(d[2]-c[2])>=0) continue;
    for (let i=entry;i<crest;i++) points[i][1]=top;
  }
}
function finishedGrades(routes:Survey[],flatDistances:Map<Pin,number>) {
  // Treat all roads incident on a junction as one height when limiting grade.
  // Lower a problematic crest to find a cut, and leave river decks suspended.
  const junctions = {} as Record<Pin,V3>;
  for (const route of routes) for (const [name,index] of route.named) {
    junctions[name]??=route.points[index]; route.points[index]=junctions[name];
  }
  for (const {points,kind} of routes) {
    if (kind==="bridge") continue;
    const y=points.map(p=>p[1]), fixes=new Set(Object.values(junctions));
    for (let i=1;i<points.length-1;i++) {
      if (fixes.has(points[i])) continue;
      const left=distance(points[i-1],points[i]),right=distance(points[i],points[i+1]);
      points[i][1]=mix(y[i],mix(y[i-1],y[i+1],left/(left+right)),.55);
    }
  }
  for (const route of routes) {
    levelApproaches(route,flatDistances,junctions);
    for (const [name,index] of route.named) route.points[index]=junctions[name];
  }
  const landings=routes.map(route=>route.named.filter(([pin])=>flatDistances.has(pin)).map(([pin,i])=>({at:route.stations[i],reach:flatDistances.get(pin)!+.001})));
  for (let pass=0;pass<=routes.length;pass++) {
    let changed=false;
    for (const [index,{points,kind,stations}] of routes.entries()) {
      const grade=kind==="hill"?.115:kind==="bridge"?.12:.085;
      for (const direction of [-1,1]) for (let i=1;i<points.length;i++) {
        const j=direction===1?i:points.length-i-1, p=points[j], q=points[j-direction];
        const flat=landings[index].some(({at,reach})=>Math.abs(at-stations[j])<=reach && Math.abs(at-stations[j-direction])<=reach);
        const limit=q[1]+(flat?0:distance(p,q)*grade);
        if (p[1]>limit+.000001) {p[1]=limit;changed=true;}
      }
    }
    if (!changed) break;
  }
  for (const route of routes) if (route.downhill) fitHairpinLandings(route);
  return junctions;
}

const extend=(a:V3,b:V3):V3=>[2*a[0]-b[0],2*a[1]-b[1],2*a[2]-b[2]];
function stretchWalk(id:string,a:V3,b:V3,offset:number,lo:number,hi:number) {
  const dx=b[0]-a[0],dz=b[2]-a[2],length=distance(a,b),t=(lo+hi)/2/length;
  const rise=(b[1]-a[1])*(hi-lo)/length, h=Math.max(.42,Math.abs(rise)/3.85);
  const walk=colliderBox(id,"sidewalk",[a[0]+dx*t+offset*dz/length,mix(a[1],b[1],t)+.085-h,a[2]+dz*t-offset*dx/length],
    [hi-lo,h,2.15],"#b8ad99",-Math.atan2(dz,dx)/radians);
  walk.name="City sidewalk";walk.parts[0].rise=rise/h;
  return walk;
}

export function miniSanDiegoRoads() {
  const paths=alignments.map(survey), objects:LayoutObject[]=[];
  const approaches=new Map<Pin,number>();
  for (const route of paths) for (const [name,index] of route.named) {
    const degree=(index===0 || index===route.points.length-1)?1:2;
    approaches.set(name,(approaches.get(name)??0)+degree);
  }
  const junctions=finishedGrades(paths,junctionLandings(paths));
  const main=paths.find(path=>path.id==="sd-coast-link")!;
  const foothills=paths.find(path=>path.id==="sd-foothills")!;
  // A compressed Mission Valley arterial connects the bay hillside to I-5's corridor.
  const nearest=(points:V3[],x:number,z:number)=>points.reduce((best,p,i)=>
    Math.hypot(p[0]-x,p[2]-z)<Math.hypot(points[best][0]-x,points[best][2]-z)?i:best,0);
  const crossing=nearest(main.points,-426.6,-707.5);
  const interchange=freewayDiamond(main,crossing,"sd-valley","Mission Valley",
    foothills.points[nearest(foothills.points,-540.6,-712.4)],[-331,2.4,-707.5],2.4);
  for (const route of paths) {
    const {id,points,name,width,kind}=route;
    // Carry the real tangent around an alignment boundary. A straight extrapolation
    // stops both end faces at the pin and leaves a wedge under the turning lane.
    const neighbor=(index:number,next:number):V3=>{
      const pin=route.named.find(([,i])=>i===index)?.[0];
      if (pin && approaches.get(pin)===2) {
        for (const other of paths) if (other!==route) {
          const connected=other.named.find(([name])=>name===pin);
          if (connected) return other.points[connected[1]===0?1:connected[1]-1];
        }
      }
      return extend(points[index],points[next]);
    };
    const tangents:[V3,V3]=[neighbor(0,1),neighbor(points.length-1,points.length-2)];
    const roads=points.slice(1).map((b,i)=>makeDeck(`${id}-road-${i}`,points[i],b,roadWidth[kind]));
    fitBendJoints(roads,points,tangents);
    const intersections=route.named.filter(([pin])=>(approaches.get(pin)??0)>2).map(([,i])=>route.stations[i]);
    for (const [i,road] of roads.entries()) {
      road.name=name;objects.push(road);
      const a=points[i], b=points[i+1], length=distance(a,b), station=route.stations[i];
      let lo=0,hi=length;
      for (const at of intersections) {
        if (at<=station+.001) lo=Math.max(lo,at+9-station);
        if (at>=station+length-.001) hi=Math.min(hi,at-9-station);
      }
      if (lo>0 || hi<length) {
        // Center and shoulder paint stop before the conflict area. The lane
        // endpoints and load-bearing deck still meet in the junction.
        if (hi-lo<.2) road.parts.length=1;
        else {
          const axis=road.parts[0].rise?0:2,mid=(lo+hi-length)/2;
          for (const stripe of road.parts.slice(1)) {
            stripe.size[axis]=(hi-lo)/road.size[axis]; stripe.position[axis]=mid/road.size[axis];
            if (axis===0) {
              const grade=(b[1]-a[1])/length/road.size[1];
              stripe.rise=grade*(hi-lo);stripe.position[1]=road.parts[0].size[1]+.018/road.size[1]+grade*mid;
            }
          }
        }
      }
      if (kind==="freeway") {
        installFreewayPaint(road,station,lo,hi,length,roadWidth[kind],
          intersections.every(j=>Math.abs(j-station-length/2)>length/2+10));
        if(route===main && Math.abs(station+length/2-interchange.chainage)<196)
          taperThroughShoulders(road,interchange.ramps,station);
      }
      if (id.startsWith("sd-city-") && hi-lo>.3) for (const side of [-1,1]) {
        objects.push(stretchWalk(`${id}-walk-${i}-${side}`,a,b,side*(width/2+.94),lo,hi));
      }
    }
    if (kind!=="bridge" && kind!=="freeway") continue;
    const rails=roadEdges(points,width-.5,(side,i)=>`${id}-rail-${side}-${i}`,tangents);
    for (const [index,rail] of rails.entries()) {
      if (kind==="freeway") {
        const i=index%(points.length-1), station=(route.stations[i]+route.stations[i+1])/2;
        if (intersections.some(junction=>Math.abs(station-junction)<26)) continue;
        if (route===main && Math.abs(station-interchange.chainage)<192) continue;
        const a=points[Math.max(0,i-1)],b=points[i],c=points[i+1],d=points[Math.min(points.length-1,i+2)];
        const turn=(b[0]-a[0])*(d[2]-c[2])-(b[2]-a[2])*(d[0]-c[0]);
        const curvature=turn/(distance(a,b)*distance(c,d)||1);
        const side=index<points.length-1?-1:1;
        const drop=rail.position[1]-ground(rail.position[0],rail.position[2]);
        if (drop<3 && side*curvature<.15) continue;
      }
      const part=rail.parts[0], rise=(part.rise??0)*rail.size[1];
      const height=Math.max(1.05,Math.abs(rise)/4);
      rail.size[1]=height; part.size[1]=1.05/height;part.position[1]=part.size[1]/2;part.rise=rise/height;
      objects.push(rail);
    }
    if (kind!=="bridge") continue;
    let lastPier=0;
    for (let i=1;i<points.length-1;i++) {
      const p=points[i],run=route.stations[i];
      if (p[1]<3.7 || run-lastPier<31 || route.stations.at(-1)!-run<13) continue;
      lastPier=run;
      const yaw=Math.atan2(points[i+1][0]-points[i-1][0],points[i+1][2]-points[i-1][2])/radians;
      const pier=colliderBox(`${id}-pier-${i}`,"viaduct-pier",[p[0],-6,p[2]],[3.8,p[1]+5.27,2.4],"#839299",yaw);
      pier.name=name+" · pier";
      pier.parts.push({shape:"box",position:[0,1-.35/pier.size[1],0],size:[width*.85/3.8,.7/pier.size[1],1.4],solid:true,color:"#789197"});
      objects.push(pier);
    }
  }
  for (const [name,degree] of approaches) {
    if (degree<3) continue;
    const [x,y,z]=junctions[name];
    // Infill sits under the three paved decks, including the descending edge of an approach.
    let top = y-.01;
    for (const dx of [-6.5,0,6.5]) for (const dz of [-6.5,0,6.5]) {
      const near = nearestSanDiegoRoad(paths,x+dx,z+dz);
      if (near.distance <= near.width/2) top = Math.min(top,near.point[1]-.025);
    }
    const apron=colliderBox("sd-junction-"+name,"harbor-forecourt",[x,top-.4,z],[13,.40,13],"#424749");
    apron.name="Street junction";objects.push(apron);
  }
  const [gateA,gateB]=paths.find(p=>p.id==="sd-harbor")!.points;
  const gateYaw=Math.atan2(gateB[0]-gateA[0],gateB[2]-gateA[2])/radians;
  const gate=colliderBox("sd-bay-start","bay-stripe",[(gateA[0]+gateB[0])/2,(gateA[1]+gateB[1])/2+.018,(gateA[2]+gateB[2])/2],[12,.02,.45],"#f4ecd2",gateYaw,false);
  gate.name="Bay to Canyon · start / finish"; objects.push(gate);
  // Face the northbound museum drive, staggered in the same lane to leave the
  // intersection and curb apron clear on simultaneous public arrivals.
  const start=paths[0], at=start.named.find(([n])=>n==="midway")![1];
  const spawns:LayoutSpawn[]=(["red","blue"] as const).map((team,i)=>{
    const station=start.stations[at]-12-i*8;
    const j=start.stations.findIndex(s=>s>=station),a=start.points[j-1],b=start.points[j];
    const d=distance(a,b),ux=(b[0]-a[0])/d,uz=(b[2]-a[2])/d,back=start.stations[j]-station;
    return {id:`spawn-${team}-1`,team,position:[b[0]-ux*back-uz*2.1,b[1]-(b[1]-a[1])*back/d,b[2]-uz*back+ux*2.1],yaw:Math.atan2(ux,uz)/radians};
  });
  const additions=[interchange.crossStreet,...interchange.ramps];
  for(const path of additions) {
    const panels=path.points.slice(1).map((b,i)=>makeDeck(path.id+"-road-"+i,path.points[i],b,path.clearWidth));
    if(path!==interchange.crossStreet){
      for(const panel of panels){
        // Right-shoulder white and left-edge yellow framing a single travel lane.
        const [floor,right,,,left]=panel.parts;
        left.color="#e9b949";
        panel.parts=[floor,left,right];
      }
    }else for(const panel of panels)panel.parts=panel.parts.slice(0,1);
    fitBendJoints(panels,path.points,[extend(path.points[0],path.points[1]),extend(path.points.at(-1)!,path.points.at(-2)!)]);
    if(path!==interchange.crossStreet){
      for(const panel of panels)taperRampEdges(panel,main,roadWidth.freeway);
      objects.push(...goreHatching(main,roadWidth.freeway,path));
    }
    for(const panel of panels)panel.name=path.name;
    objects.push(...panels);
  }
  objects.push(...interchange.supports);
  const roadPaths=[...paths,...additions];
  const ends=missionValleyStreetEnds(interchange.crossStreet.points.at(-1)!,interchange.crossStreet.width);
  objects.push(...ends.objects);
  return {objects,paths:roadPaths,gradingPaths:[...roadPaths,...ends.roads],spawns,junctions,interchange};
}
