import { fittedPier, garagePart } from "./structureTrim.ts";
import type { LayoutObject, V3 } from "../document/layoutDocument.ts";
import { excavationRun } from "../generation/excavationProfile.ts";
import type { Family as Part } from "./transitPack.ts";

type Family=Exclude<Part,`wb-${string}`>;
export type TransitSlot={family:Family;node:string;item:LayoutObject;at:V3;size:V3;yaw:number;replace:boolean};
export function transitSlots(objects:LayoutObject[]){
  const slots:TransitSlot[]=[],ids=new Set(objects.map(o=>o.id));
  for(const item of objects){
    const {id,piece,size,position,yaw}=item;
    const add=(family:Family,node:string,at:V3=[0,0,0],scale:V3=[1,1,1],replace=true,spin=0)=>{
      const angle=yaw*Math.PI/180,c=Math.cos(angle),s=Math.sin(angle);
      slots.push({item,family,node,at:[position[0]+at[0]*c+at[2]*s,position[1]+at[1],
        position[2]-at[0]*s+at[2]*c],size:scale,yaw:yaw+spin,replace});
    };
    const middle:V3=[0,size[1]/2,0];
    if(piece==="parked-airliner"){
      // The measured model faces +Z. Its wheels sit 0.34454 units below the origin.
      const sy=size[1]*15.8/3.9;
      add("Airliner","Mesh",[0,.34454*sy-size[1]*1.68/3.9,0],[size[0]/1.7775,sy,size[2]*.6],true,180);
    }else if(piece==="moored-boat"){
      add("Yacht","Mesh",[0,size[1]*1.24,0],[size[0]*1.92,size[1]*3.25,size[2]/1.89]);
    }else if(fittedPier(item)){
      add("Bridge","Pier",middle,size);
    }else if((id==="metro-cover" || id==="crossing-cover") && piece==="excavated-tunnel-roof"){
      // Six contiguous bays under the original lid. Keep the guide posts,
      // working lights and road paint on their existing physical anchors.
      for(let k=0;k<6;k++)for(const node of ["Walk","Kick","Vault","Crown"])
        add("Bore",node,[0,-5.95*size[1]/1.2,(k-2.5)*size[2]/6],[size[0]/16,size[1]/1.2,size[2]/6],false);
    }else if(garagePart(id)){
      if(piece==="garage-column")add("Garage","Column",middle,size);
      else if(piece==="garage-parapet" && /-edge-[WE]$/.test(id))add("Garage","Wall",middle,size);
      else if(piece==="garage-apron" && /-row-[WE]$/.test(id))add("Garage","Bays",middle,size);
      else if(piece==="intersection" && id.endsWith("-landing"))add("Garage","Landing",middle,size);
      else if(piece==="garage-turn" && id.endsWith("-apron"))add("Garage","Apron",middle,size);
      else if((piece==="garage-turn" || piece==="garage-ramp-turn") && /-turn-[WE]$/.test(id))
        add("Garage","Landing",middle,size);
      else if(piece==="road" && id.endsWith("-aisle")){
        add("Garage","Aisle",middle,size);
        const coveredPass=id.endsWith("garage-0-aisle") && ids.has(id.replace(/0-aisle$/,"1-aisle"));
        if(ids.has(id.replace(/aisle$/,"W-column-0")) || coveredPass){
          const sx=size[0]/7.3152,sz=size[2]/43.8912;
          add("Garage","Ducts",[0,size[1],0],[sx,1,sz],false);
          add("Garage","Ceiling",[0,size[1]+(coveredPass?3.72:3.68),0],[18.28*sx,.035,size[2]],false);
        }
      }
    }
  }
  return slots;
}

// Follow the actual inlet alignment, including the rotated Regional Drive.
// Never draw a steel arch over a gap left by a moved or deleted road.
export function bridgePath(objects:LayoutObject[]){
  const road=new Map(objects.map(o=>[o.id,o]));
  const points:V3[]=[];
  const crossing=road.has("crossing-deck-0");
  for(let i=0;i<10;i++){
    const o=road.get(crossing?"crossing-deck-"+i:"airfield-road-"+(69+i));
    const run=o?.piece==="excavated-road"?excavationRun(o):null;
    if(!run || Math.abs(run.width-9)>.01 || Math.hypot(run.b[0]-run.a[0],run.b[2]-run.a[2])<5)return [];
    if(i===0)points.push(run.a);
    const [x,y,z]=points.at(-1)!;
    if(Math.hypot(x-run.a[0],y-run.a[1],z-run.a[2])>.14)return [];
    const prev=points.at(-2);
    if(prev && (x-prev[0])*(run.b[0]-x)+(z-prev[2])*(run.b[2]-z)<=0)return [];
    points.push(run.b);
  }
  return points;
}

export function archPoint(points:V3[],u:number,y:number,across:number):V3{
  const t=Math.max(0,Math.min(1,u+.5))*(points.length-1);
  const i=Math.min(points.length-2,Math.floor(t)),f=t-i;
  const a=points[i],b=points[i+1];
  // Interpolate the deck normal at each pier so all arch chords meet.
  function normal(j:number){
    const p=points[Math.max(0,j-1)],q=points[Math.min(j+1,points.length-1)];
    const dx=q[0]-p[0],dz=q[2]-p[2],length=Math.hypot(dx,dz);
    return [dz/length,-dx/length];
  }
  const n=normal(i),m=normal(i+1);
  return [a[0]+f*(b[0]-a[0])+across*(n[0]+f*(m[0]-n[0])),a[1]+f*(b[1]-a[1])+y,
    a[2]+f*(b[2]-a[2])+across*(n[1]+f*(m[1]-n[1]))];
}

// At the inlet, keep the terminal, marina and garage texture sets off the GPU.
// Use separate exit distances to avoid reloading as a driver turns around.
const distances={Garage:88,Airliner:145,Yacht:105,Bore:110,Bridge:280,Asphalt:0};
export function nearbyTransit(slots:TransitSlot[],path:V3[],camera:V3,active:ReadonlySet<Part>){
  const next=new Set<Part>();
  function check(family:Family,[x,y,z]:V3){
    const range=distances[family]+(active.has(family)?32:0);
    if(Math.hypot(camera[0]-x,camera[1]-y,camera[2]-z)<range)next.add(family);
  }
  for(const s of slots)if(!next.has(s.family))check(s.family,s.at);
  if(path.length)check("Bridge",path[5]);
  return next;
}

// A 240 m bridge starts 120 m from its pivot. At the approach, rank the
// actual deck ahead of small details such as the garage pillars behind it.
export function structureDistance(item:LayoutObject,p:{x:number;y:number;z:number}){
  const asset = item.model?.asset;
  if (!asset?.startsWith("wb-") && !asset?.startsWith("tricities-")) return Math.hypot(p.x-item.position[0],p.y-item.position[1],p.z-item.position[2]);
  return footprintDistance(item, p);
}

export function footprintDistance(item:LayoutObject,p:{x:number;y:number;z:number}){
  const dx=p.x-item.position[0],dy=p.y-item.position[1],dz=p.z-item.position[2];
  const a=item.yaw*Math.PI/180,c=Math.cos(a),s=Math.sin(a);
  return Math.hypot(Math.max(0,Math.abs(dx*c-dz*s)-item.size[0]/2),
    Math.max(0,-dy,dy-item.size[1]),Math.max(0,Math.abs(dx*s+dz*c)-item.size[2]/2));
}
