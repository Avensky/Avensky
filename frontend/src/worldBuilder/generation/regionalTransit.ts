import { makePieceObject, pieceById, type LayoutObject, type V3 } from "../document/layoutDocument.ts";
import { terrainPatch } from "../document/terrainGrid.ts";
import { region } from "./binationalGeo.ts";
import { colliderBox } from "./excavation.ts";
import { makeDeck } from "./geographicRoadDeck.ts";
import { atGradeCrossings, trackOffset, twinBedWidth, crossingGates, lengthXZ, lerp, projectAlong } from "./railCrossings.ts";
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

  const points=mts.points.map(([lon,lat]):V3=>{const {x,z}=region.project(lon,lat);return [x,0,z];});
  // Use the survey as a guide. Extend the game stub past
  // both terminals for three-car consists in the compressed game grid.
  const start=lerp(points[0],points[2],-42/lengthXZ(points[0],points[2]));
  const rail=[start,...[2,3,4,5,6,8,9,11,13,15,18,20,21].map(i=>points[i])];
  const platform=lerp(start,rail[1],projectAlong(start,rail[1],station.x,station.z));
  if(Math.hypot(platform[0]-station.x,platform[2]-station.z)>1)throw Error("Review Barrio Logan platform");
  const yaw=Math.atan2(rail[1][2]-start[2],start[0]-rail[1][0])*deg;
  // GTFS supplies horizontal geometry. Fit the platform and track bed to
  // the game streets, keeping the crossing just under the driving surface.
  // Reserve the wider wedge east of the station. Only the driveway meets
  // the skewed frontage. The aisles follow the platform through its full length.
  const horizontal=frame(platform,yaw);
  rail[1]=horizontal(-45,0,0);
  rail[13]=lerp(rail[12],rail[13],1+56/lengthXZ(rail[12],rail[13]));
  // A switchback in the compressed trace swung adjoining cabs into the
  // opposite track. Ease into the crossing and blend back to the last tangent.
  const bend=rail[2],exit=rail[7];
  exit[0]-=2.4;
  const control:V3=[exit[0],0,bend[2]+(exit[0]-bend[0])*Math.tan(-yaw/deg)];
  for(let i=3;i<7;i++){
    const t=(i-2)/5;
    rail[i]=lerp(lerp(bend,control,t),lerp(control,exit,t),t);
  }
  for(let i=8;i<12;i++){
    const t=(i-7)/5;
    rail[i]=lerp(exit,rail[12],t);
    rail[i][0]=lerp(exit,rail[12],t*t*(3-2*t))[0];
  }
  const [targetX,,targetZ]=horizontal(42.5,0,-39);
  const access=nearest(street,targetX,targetZ,4);
  const skew=(access.yaw-yaw)/deg;
  const driveEnd=(access.p[0]-platform[0])*Math.sin(yaw/deg)+(access.p[2]-platform[2])*Math.cos(yaw/deg)
    +street.width/2-3.6*Math.abs(Math.tan(skew));
  const parkingY=access.p[1];
  const crossingY=nearest(street,rail[7][0],rail[7][2],0).p[1]-.02;
  rail.forEach((p,i)=>{p[1]=i<2?parkingY-.16:i===2?crossingY+1.17:i===3?crossingY+.61:i===4?crossingY+.21:crossingY;});
  const hits=atGradeCrossings(rail,roads,trackOffset);
  if(hits.length!==1||hits[0].road!==street.id)throw Error("Review Blue Line crossings");
  const objects:LayoutObject[]=rail.slice(1).map((b,i)=>{
    const bed=makeDeck("mts-track-"+String(i).padStart(2,"0"),rail[i],b,twinBedWidth);
    bed.parts=bed.parts.slice(0,1);
    bed.piece="trolley-track";bed.name="Blue Line";bed.color="#706a60";
    return bed;
  });
  objects.push(...crossingGates("mts-gate-0",hits[0]),...palmStops(road("bin-ib-palm")));
  const at=frame([platform[0],parkingY+.13,platform[2]],yaw);
  for(const side of [-1,1]){
    const suffix=side<0?"":"-opposite", facing=yaw+(side<0?0:180);
    const plaza=colliderBox("mts-platform"+suffix,"sidewalk",at(0,-4,side*6.85),[90,4,5.6],"#bcbab0",facing);
    plaza.name=mts.station.name+(side<0?"":" · opposite platform");
    if(side<0)plaza.trolley={paint:"#c91c29",wrap:"plain"};
    objects.push(plaza,prop(139,"mts-canopy"+suffix,"Blue Line shelter",at(0,0,side*8.45),facing));
    for(const x of [-36,-22,-7,7,22,36]){
      const key=Math.abs(x)===7?(x<0?"w":"e"):String(x);
      objects.push(prop(166,"mts-bench-"+key+suffix,"Platform bench",at(x,0,side*8.3),facing));
    }
  }
  // Walk around the terminal end beyond the stopped train's nose.
  objects.push(colliderBox("mts-transfer","sidewalk",at(47,-4,0),[4,4,19.3],"#bcbab0",yaw));
  objects.push(prop(219,"mts-rack","Bike parking",at(-14,0,-8.3),yaw));
  const slab=(id:string,z:number,d:number,w=57)=>
    colliderBox("mts-"+id,"parcel-foundation",at(42.5,-4.13,z),[w,4,d],id==="path"?"#bcbab0":"#505456",yaw);
  const drive=slab("drive",(driveEnd-27.4)/2,-27.4-driveEnd,6.6);
  drive.parts[0].rise=access.grade*drive.size[0]/drive.size[1]/Math.cos(skew);
  objects.push(slab("parking",-19.2,16.4),drive,slab("path",-10.325,1.35));
  // Fan the fill out below the parking slab, keeping it below the angled
  // street even at the west end. Leave the surveyed grade outside the site.
  const apron=[-32,-27.4,-12,-9.6,-4,4,9.6,15].map(v=>[-50,-45,14,45,71,76].map(u=>
    at(u,u===-50||u===76||v===-32||v===15||v<-9.6&&u<14||v>=4&&u>45?-5:-.55,v)));
  objects.push(terrainPatch("mts-grade","Station embankment",apron,"#908863","terrain-grid","grass"));
  const banks=rail.map((p,i)=>{
    const a=rail[Math.max(0,i-1)],b=rail[Math.min(rail.length-1,i+1)];
    const place=frame(p,Math.atan2(b[0]-a[0],b[2]-a[2])*deg);
    return [-9,-4.76,4.76,9].map(u=>place(u,Math.abs(u)>5?-5:-.095,0));
  });
  objects.push(terrainPatch("mts-ballast","Track embankment",banks,"#827659","terrain-grid","grass"));
  return {objects,profile:{points:rail,width:9.6,elevated:false}};
}
