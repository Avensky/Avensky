import { makePieceObject, pieceById, type LayoutObject, type V3 } from "../document/layoutDocument.ts";
import { terrainPatch } from "../document/terrainGrid.ts";
import { region } from "./binationalGeo.ts";
import { colliderBox } from "./excavation.ts";
import { makeDeck } from "./geographicRoadDeck.ts";
import { atGradeCrossings, crossingGates, lengthXZ, lerp, projectAlong } from "./railCrossings.ts";
import mts from "./regionalTransit.json" with {type:"json"};

type Road=Parameters<typeof atGradeCrossings>[1][number];
const deg=180/Math.PI;
const prop=(node:number,id:string,name:string,p:V3,yaw:number)=>makePieceObject(pieceById("stage-prop-"+node)!,id,name,p,yaw);
function frame(p:V3,yaw:number){
  const c=Math.cos(yaw/deg),s=Math.sin(yaw/deg);
  return (u:number,h:number,v:number):V3=>[p[0]+c*u+s*v,p[1]+h,p[2]-s*u+c*v];
}
function nearest(road:Road,x:number,z:number,clearance:number){
  const candidates=road.points.slice(1).flatMap((b,i)=>{
    const a=road.points[i],margin=clearance/lengthXZ(a,b);
    if(margin>=.5)return [];
    const p=lerp(a,b,Math.max(margin,Math.min(1-margin,projectAlong(a,b,x,z))));
    return [{p,grade:(b[1]-a[1])/lengthXZ(a,b),distance:Math.hypot(p[0]-x,p[2]-z),yaw:Math.atan2(a[2]-b[2],b[0]-a[0])*deg}];
  }).sort((a,b)=>a.distance-b.distance);
  if(!candidates.length||candidates[0].distance>36)throw Error("Transit stop too far from "+road.id);
  return candidates[0];
}

export function palmStops(road:Road){
  return mts.bus.flatMap(stop=>{
    const {x,z}=region.project(stop.lon,stop.lat), snap=nearest(road,x,z,5.5);
    if(snap.distance>10)throw Error("Review Palm Avenue stop "+stop.id);
    // Normalize the tangent to vehicle travel. Local +Z then points to
    // the driver's right and the open side of the shelter faces the bus.
    const yaw=snap.yaw+((Math.cos(snap.yaw/deg)>0)===stop.eastbound?0:180);
    const at=frame(snap.p,yaw),edge=road.width/2;
    const pad=colliderBox("mts-pad-"+stop.id,"sidewalk",at(0,-1.85,edge+1.85),[10,2,3.7],"#b4b2a9",yaw);
    pad.name="Boarding pad "+stop.id;
    return [pad,prop(139,"mts-bus-"+stop.id,stop.route+" · "+stop.name,at(-1,.15,edge+2.62),yaw+180),
      prop(166,"mts-seat-"+stop.id,"Waiting bench",at(2.85,.15,edge+2.65),yaw+180)];
  });
}

export function regionalTransit(roads:Road[]){
  const road=(id:string)=>{
    const r=roads.find(o=>o.id===id);
    if(!r)throw Error("Missing transit street "+id);
    return r;
  };
  const street=road("bin-barrio-approach"), station=region.project(mts.station.lon,mts.station.lat);
  const access=nearest(street,station.x,station.z,0);
  const points=mts.points.map(([lon,lat]):V3=>{const {x,z}=region.project(lon,lat);return [x,0,z];});
  // Surveyed shape vertices retained at bends. Extend the stub past
  // the platform so the stationary car never hangs off the track.
  const start=lerp(points[0],points[2],-12/lengthXZ(points[0],points[2]));
  const rail=[start,...[2,3,4,5,6,8,9,11,13,15,18,20,21].map(i=>points[i])];
  const platform=lerp(start,rail[1],projectAlong(start,rail[1],station.x,station.z));
  if(Math.hypot(platform[0]-station.x,platform[2]-station.z)>1)throw Error("Review Barrio Logan platform");
  const yaw=Math.atan2(rail[1][2]-start[2],start[0]-rail[1][0])*deg;
  // GTFS supplies horizontal geometry. Fit the platform and track bed to
  // the game streets, keeping the crossing just under the driving surface.
  const parkingY=access.p[1]+8.5*access.grade;
  const crossingY=nearest(street,rail[7][0],rail[7][2],0).p[1]-.02;
  rail.forEach((p,i)=>{p[1]=i<2?parkingY-.16:i===2?crossingY+.53:crossingY;});
  const hits=atGradeCrossings(rail,roads);
  if(hits.length!==1||hits[0].road!==street.id)throw Error("Review Blue Line crossings");
  const objects:LayoutObject[]=rail.slice(1).map((b,i)=>{
    const bed=makeDeck("mts-track-"+String(i).padStart(2,"0"),rail[i],b,3.4);
    bed.parts=bed.parts.slice(0,1);
    bed.piece="trolley-track";bed.name="Blue Line";bed.color="#706a60";
    return bed;
  });
  objects.push(...crossingGates("mts-gate-0",hits[0]),...palmStops(road("bin-ib-palm")));
  const at=frame([platform[0],parkingY+.13,platform[2]],yaw);
  const plaza=colliderBox("mts-platform","sidewalk",at(0,-4,-4.55),[30,4,6.2],"#bcbab0",yaw);
  plaza.name=mts.station.name;
  plaza.trolley={paint:"#c91c29",wrap:"plain"};
  objects.push(plaza,prop(139,"mts-canopy","Blue Line shelter",at(0,0,-6.48),yaw),
    prop(166,"mts-bench-w","Platform bench",at(-5,0,-6.35),yaw),
    prop(166,"mts-bench-e","Platform bench",at(5,0,-6.35),yaw),
    prop(219,"mts-rack","Bike parking",at(10,0,-6.6),yaw));
  const lot=frame([access.p[0],parkingY,access.p[2]],access.yaw);
  const slab=(id:string,x:number,z:number,w:number,d:number,color:string)=>
    colliderBox("mts-"+id,"parcel-foundation",lot(x,-4,z),[w,4,d],color,access.yaw);
  objects.push(slab("parking",8.5,13.65,16,9.7,"#505456"),slab("drive",8.5,6.7,6,4.6,"#606366"),
    slab("path",8.5,21.1,2.8,5.6,"#bcbab0"));
  const drive=objects.find(o=>o.id==="mts-drive")!;
  drive.parts[0].rise=access.grade*drive.size[0]/drive.size[1];
  // Match the physical ground to the raised station and track. The regional
  // survey is much coarser than a platform or ballast shoulder.
  const apron=[-31,-21,-7,-2,4].map(v=>[-24,-14,15,25].map(u=>
    at(u,Math.abs(u)>15||v===-31||v===4?-5:v===-21?-.68:-.42,v)));
  objects.push(terrainPatch("mts-grade","Station embankment",apron,"#908863","terrain-grid","grass"));
  const banks=rail.map((p,i)=>{
    const a=rail[Math.max(0,i-1)],b=rail[Math.min(rail.length-1,i+1)];
    const place=frame(p,Math.atan2(b[0]-a[0],b[2]-a[2])*deg);
    return [-8,-2.96,2.96,8].map(u=>place(u,Math.abs(u)>3?-5:-.095,0));
  });
  objects.push(terrainPatch("mts-ballast","Track embankment",banks,"#827659","terrain-grid","grass"));
  return {objects,profile:{points:rail,width:6,elevated:false}};
}
