import { colliderBox } from "./excavation.ts";
import type { LayoutObject, V3 } from "../document/layoutDocument.ts";

// Airport positions, runway orientation and source length are geographic.
// Gameplay preserves the geographic bearing and gives assisted aircraft room to rotate and stop.
export const regionalAirports = [
  { code:"SAN", name:"San Diego International", lon:-117.18966, lat:32.73356,
    runway:"09/27", bearing:106, length:2865, elevationM:5.1,
    source:"https://www.faa.gov/air_traffic/publications/atpubs/aip_html/part3_ad_2.0_california.html",
    architecture:"https://www.san.org/wp-content/uploads/2025/11/Public-Notice-Materials.pdf#page=5",
    landmark:"Terminal 1 · linear glazed hall, four levels and a projecting canopy" },
  { code:"MYF", name:"Montgomery-Gibbs Executive", lon:-117.13956, lat:32.81572,
    runway:"10L/28R", bearing:115, length:1401, elevationM:130.2,
    source:"https://www.sandiego.gov/sites/default/files/2026-05/2026-04-08-myf-alp-faa-signed.pdf",
    architecture:"https://www.sandiego.gov/sites/default/files/2025-11/montgomery-gibbs-amp-draft-peir.pdf#page=50",
    landmark:"General aviation · separate tower, terminal and fixed-base operator hangars" },
  { code:"SDM", name:"Brown Field Municipal", lon:-116.98055, lat:32.57273,
    runway:"08L/26R", bearing:96, length:2430, elevationM:160.3,
    source:"https://www.sandiego.gov/sites/default/files/2025-08/f-cultural-resources-technical-report.pdf#page=16",
    architecture:"https://docs.sandiego.gov/council_reso_ordinance/rao2025/R-316449.pdf#page=19",
    landmark:"1943 terminal · central four-story tower and four nose-end hangars" },
  { code:"TIJ", name:"Tijuana Internacional", lon:-116.96996, lat:32.54106,
    runway:"09/27", bearing:99, length:2960, elevationM:148,
    source:"https://www.aeropuertosgap.com.mx/en/tijuana-3/about-the-airport.html",
    architecture:"https://bnamx.org.mx/participante/nuevo-edificio-procesador-del-aeropuerto-internacional-de-tijuana/",
    landmark:"Terminal and CBX · four-level passenger processor and enclosed pedestrian link" },
] as const;
export type AirportCode = typeof regionalAirports[number]["code"];
type Project = (lon:number,lat:number) => {x:number;z:number};
export const runwayId = (code:AirportCode) => "regional-runway-"+code.toLowerCase();
const radians = Math.PI/180;

export const regionalFlightLegs = regionalAirports.flatMap(from => regionalAirports
  .filter(to=>to.code!==from.code).map(to=>{
    const dLat=(to.lat-from.lat)*radians, dLon=(to.lon-from.lon)*radians;
    const a=Math.sin(dLat/2)**2+Math.cos(from.lat*radians)*Math.cos(to.lat*radians)*Math.sin(dLon/2)**2;
    return { from:from.code, to:to.code, distanceKm:12742*Math.asin(Math.sqrt(a)) };
  }));

// Local +Z faces the departure bearing. The asphalt is deliberately wider and
// the shortest runway longer than a literal 1:8 copy, accounting for full-size aircraft.
export function regionalAirportSites(project:Project) {
  return regionalAirports.map(airport=>{
    const {x,z}=project(airport.lon,airport.lat);
    const yaw=180-airport.bearing;
    return {airport,x,z,yaw,width:48,length:Math.max(275,airport.length/8)};
  });
}

function detail(o:LayoutObject, center:V3, size:V3, color:string, solid=false) {
  o.parts.push({shape:"box",position:center.map((v,i)=>v/o.size[i]) as V3,
    size:size.map((v,i)=>v/o.size[i]) as V3,color,solid});
}

// Original simplified exteriors. Layout and floor/structure counts come from
// the linked airport plans. Local offsets and facade bays are gameplay dimensions.
export function regionalAirportObjects(project:Project, ground:(x:number,z:number)=>number=()=>0) {
  const objects:LayoutObject[]=[];
  for(const {airport,x,z,yaw,width,length} of regionalAirportSites(project)) {
    const a=yaw*radians, c=Math.cos(a),s=Math.sin(a), top=ground(x,z)+.24;
    function point(u:number,v:number) {return [x+c*u+s*v,z-s*u+c*v] as const;}
    function building(key:string,name:string,piece:string,u:number,v:number,y:number,size:V3,color:string) {
      const [bx,bz]=point(u,v);
      const o=colliderBox("regional-"+airport.code.toLowerCase()+"-"+key,piece,[bx,y,bz],size,color,yaw);
      o.name=name; objects.push(o); return o;
    }
    const strip=colliderBox(runwayId(airport.code),"runway",[x,top-.24,z],[width,.24,length],"#51585b",yaw);
    strip.name=airport.name+" · runway "+airport.runway; objects.push(strip);
    const white="#eeeece";
    for (const side of [-1,1]) {
      detail(strip,[side*(width/2-1),.255,0],[.32,.025,length-4],white);
      for (let lane=-3;lane<=3;lane++) if(lane) detail(strip,[lane*2.5,.255,side*(length/2-15)],[1.1,.025,13],white);
      for (let i=-6;i<=6;i++) detail(strip,[side*(width/2-.35),.29,i*(length-6)/12],[.6,.1,.65],i===-6||i===6?"#82e0aa":"#eee2b9");
    }
    for(let i=-4;i<=4;i++) detail(strip,[0,.255,i*length/12],[.65,.025,length/25],white);

    const side=airport.code==="TIJ"?1:-1;
    const apron=building("apron",airport.code+" · terminal apron","apron",side*42,0,top-.25,[36,.24,150],"#8c918c");
    for(let i=-2;i<=2;i++) detail(apron,[0,.253,i*23],[26,.025,.25],"#dcc766");
    const base=(key:string,name:string,piece:string,u:number,v:number,size:V3,color:string)=>
      building(key,name,piece,side*u,v,top-.01,size,color);
    if(airport.code==="SAN") {
      const hall=base("t1","Terminal 1 · bayfront hall","terminal-hall",71,0,[20,10,116],"#59838b");
      for(let level=1;level<=4;level++) detail(hall,[0,level*2.5,0],[20.45,.4,116],"#dce1d6");
      detail(hall,[0,10.4,0],[27,.8,119],"#f2efdc",true);
      for(let j=-5;j<=5;j++) detail(hall,[-9.9,5,j*10],[.65,10,.7],"#bec3b7");
    } else if(airport.code==="SDM") {
      const hall=base("historic","Building 2002 · historic administration tower","terminal-hall",69,42,[16,5,30],"#c1b79e");
      detail(hall,[0,5,0],[16.5,.45,30.5],"#777a71");
      detail(hall,[0,8,0],[5.2,6,5.2],"#ddd8c6",true);
      detail(hall,[0,9.8,0],[7,.46,7],"#515e61",true);
      // A separate cab keeps the tall tower's part coordinates within the editor limits.
      const cab=building("tower-cab","Building 2002 · glazed tower cab","control-tower",side*69,42,top+10.9,[6.6,3,6.6],"#739398");
      detail(cab,[0,3.12,0],[7.2,.35,7.2],"#ddd8c6");
      for(let i=0;i<4;i++) {
        // City historic inventory measures each of the four nose-end hangars at 81 × 72 ft.
        const h=base("hangar-"+i,"Historic nose-end hangar "+(i+1),"hangar",77,-57+i*19,[24.69*.72,7.5,21.95*.72],"#b1b1a4");
        detail(h,[0,7.4,0],[h.size[0],1,h.size[2]*.51],"#d4d1c0");
        detail(h,[h.size[0]/2,2.6,0],[.16,5.2,h.size[2]*.81],"#5d686e");
      }
    } else if(airport.code==="MYF") {
      base("terminal","Montgomery-Gibbs · terminal and restaurant","terminal-hall",66,6,[11,5,18],"#bba991");
      for(const [key,v] of [["coast",-31],["crown",-59]] as const) {
        const h=base(key,"Montgomery-Gibbs · "+(key==="coast"?"Coast Air":"Crownair")+" hangar","hangar",74,v,[24,9,25],"#d4d0c0");
        detail(h,[11.98,3.4,0],[.22,6.8,21],"#66777b");detail(h,[0,9.18,0],[25,.4,26],"#889196");
      }
      const tower=base("tower","Montgomery-Gibbs · east tower","control-tower",66,51,[4,14,4],"#d5cfbc");
      detail(tower,[0,13.8,0],[6.8,3.1,6.8],"#54717b",true);
    } else {
      const hall=base("processor","Edificio Procesador · four passenger levels","terminal-hall",76,-14,[27,11,44],"#82969a");
      for(let level=1;level<=4;level++) detail(hall,[0,level*2.75,0],[28,.4,45],"#d7dec6");
      base("terminal","Tijuana · passenger terminal","terminal-hall",72,39,[21,8,51],"#c0b8aa");
      const bridge=building("cbx","Cross Border Xpress · pedestrian skybridge","pedestrian-bridge",side*102,-14,top+5,[25,3.2,4.3],"#87999a");
      detail(bridge,[0,3.25,0],[25,.36,4.7],"#e4ddc7");
      for(const end of [-1,1]) building("pier-"+end,"CBX · skybridge supports","bridge-pier",side*102+end*9,-14,top,[1.1,5,2.5],"#a79d8b");
    }
  }
  return objects;
}
