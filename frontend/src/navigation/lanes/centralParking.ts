import type { LayoutObject } from "../../worldBuilder/document/layoutDocument.ts";

// Shared by the regional builder and GPS. X/Z are the street centerline
// opposite each entrance. Grade runs along the court's local +X axis.
export const courts = [
  {key:"court", name:"Logan Court", road:"post", x:316, z:85, y:2.9051, grade:0, dx:0, dz:1, pairs:12, shared:16},
  {key:"skyline", name:"Downtown Skyline", road:"west-link", x:30.43956, z:-92,
    y:6-20.5*.5/76.2, grade:.5/76.2, dx:1, dz:0, pairs:8, shared:9},
  {key:"village", name:"East Village", road:"village", x:132, z:-17.92845,
    y:4.6+16.6*4.29728/63.60204, grade:4.29728/63.60204, dx:0, dz:-1, pairs:6, shared:7},
  {key:"italy", name:"Little Italy", road:"union", x:-17.71884, z:-88,
    y:4.37-.5*.36/26.2, grade:-.36/26.2, dx:1, dz:0, pairs:5, shared:6},
  {key:"hill", name:"Hillcrest", road:"hillcrest", x:124.09974, z:-381,
    y:19.2+22.6*6.95574/80.26035, grade:6.95574/80.26035, dx:1, dz:0, pairs:6, shared:7},
];

const curbs = [
  {key:"plaza",name:"Logan Heights",x:271.5,y:3.68,grade:.2/80.2, shared:9,
    stations:[-30,-22.5,-15,-7.5,7.5,15,22.5]},
  {key:"arcade",name:"Library & Mercado",x:364.5,y:4.265,grade:.97/80.2,shared:7,
    stations:[-27,-19.5,-12,-4.5,15,22.5]},
];

type Point = { x:number; y:number; z:number };
type Access = { road:string; mouth:Point; aisle:Point; curb:boolean };
type Stall = {
  id:string; name:string; site:string; district:string; shared:boolean;
  center:Point; yaw:number; width:number; depth:number; grade:number; access:Access;
};
export const stallPitch = 3.5;
export function courtDimensions(key:string) {
  // The existing walls and apartment terraces bound Logan Court to 20 m.
  return key==="court" ? {start:8,aisle:7,depth:6.1} : {start:12,aisle:8,depth:6.5};
}
function plan() {
  const stalls = new Map<string, Stall>();
  function add(site:{key:string; name:string; shared:number}, index:number,
    center:Point, yaw:number, width:number, depth:number, grade:number, access:Access) {
    const shared = index<site.shared;
    const number = String(index+1).padStart(2,"0");
    const id = "sd-park-"+site.key+"-"+number;
    const name = site.name+" "+number+" · "+(shared?"Shared":"Player");
    stalls.set(id,{id,name,site:site.key,district:site.name,shared,center,yaw,width,depth,grade,access});
  }
  for (const lot of courts) {
    const {key,x,y,z,dx,dz,pairs}=lot;
    const {start,aisle,depth}=courtDimensions(key);
    for(let i=0;i<pairs;i++)for(const side of [-1,1]){
      const along=start+1+(i+.5)*stallPitch, across=side*(aisle+depth)/2;
      const turn={x:x+dx*along,y,z:z+dz*along};
      const center={x:turn.x+dz*across,y,z:turn.z-dx*across};
      // Keep the stalls closest to the driveway available for arrivals.
      add(lot,2*(pairs-1-i)+(side===1?1:0),center,Math.atan2(side*dz,-side*dx)*180/Math.PI,
        stallPitch,depth,0,{road:"bin-city-"+lot.road,mouth:{x,y,z},aisle:turn,curb:false});
    }
  }
  for(const street of curbs)for(const [i,t] of street.stations.entries())for(const side of [-1,1]){
    const mouth={x:street.x+t,y:street.y+t*street.grade,z:33};
    const center={...mouth,z:mouth.z+side*4.85};
    add(street,i*2+(side===1?1:0),center,side*90,2.3,7.5,side*street.grade,
      {road:"bin-city-"+street.key,mouth,aisle:mouth,curb:true});
  }
  return stalls;
}
const stalls=plan();
export function centralParkingPlan() { return stalls.values(); }

// An editor can move, resize or remove a marker. Never route to the former
// court or allocate it to a future resident solely because the ID survived.
function installed(bay:LayoutObject) {
  const s=stalls.get(bay.id);
  if(!s || bay.solid || bay.piece!=="parking-bay")return;
  const [x,y,z]=bay.position;
  if(Math.hypot(x-s.center.x,y-.003-s.center.y,z-s.center.z)<.02 &&
    Math.abs(bay.size[0]-s.width)<.01 && Math.abs(bay.size[2]-s.depth)<.01 &&
    Math.cos((bay.yaw-s.yaw)*Math.PI/180)>.9999)return s;
}
export function centralParkingAccess(bay:LayoutObject) { return installed(bay)?.access; }

// Planning eligibility only. The live reservation service still owns each
// claim. A missing, moved or already claimed space never becomes overflow.
export function availableCentralBays(bays:readonly LayoutObject[], site:string, driver:"player"|"npc",
  occupied:ReadonlySet<string>) {
  return bays.filter(bay=>{
    const stall=installed(bay);
    return stall?.site===site && (driver==="player" || stall.shared) && !occupied.has(bay.id);
  });
}

// The menu offers directions to the entrance, never a speculative vacancy.
// Count only intact markers present in this room's installed layout.
export function centralParkingAreas(objects:readonly LayoutObject[]) {
  const roads = new Set(objects.filter(o=>o.piece==="excavated-road" && o.solid).map(o=>o.id));
  const areas = new Map<string, {
    id:string; name:string; entry:Point; curb:boolean; total:number; players:number;
  }>();
  for(const bay of objects) {
    const stall = installed(bay);
    if(!stall || !roads.has(stall.access.road))continue;
    const { site, district, access }=stall;
    let area=areas.get(site);
    if(!area){
      area={id:site,name:district,entry:access.mouth,curb:access.curb,total:0,players:0};
      areas.set(site,area);
    }
    area.total++;
    if(!stall.shared)area.players++;
  }
  return [...areas.values()];
}
