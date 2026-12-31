import { rebuildRails } from "../fences/rebuildRails.ts";
import { emptyLayout, type LayoutObject, type V3, type WorldLayout } from "../document/layoutDocument.ts";
import { terrainPatch } from "../document/terrainGrid.ts";
import { COASTAL_MAP_ID } from "./coastalMap.ts";
import { colliderBox, excavateRoute } from "./excavation.ts";
import { fitBendJoints } from "./bendJoints.ts";
import { guidePost } from "./fixturePieces.ts";
import { paintHighway } from "./lakeAster.ts";
import { distance } from "./linkCurves.ts";
import { aisle, count, depth, floorHeight, half, markBay, run } from "./passParking.ts";
import { roadEdges } from "./roadEdges.ts";

export type ParkingRecipe = { above:number; below:number };
const radius=13, landing=10, center=14, front=-5-run-12;
export const floorName=(level:number,above:number)=>level<0?"B"+(-level):level===0?"Street":level===above-1?"Roof":"P"+(level+1);
export const deckColors=["#aa81da","#5092da","#4bc3a4","#fab956","#f08061","#ea84ae","#90d5f1"];

// A full turn around a daylight well between each pair of floors. Both
// ends meet the same cross aisle, one on each side of a level T junction.
function spiral(y:number,id:string) {
  const points:V3[]=[[landing,y,0],[center,y,0]];
  for (const side of [1,-1]) {
    for (let k=1;k<=16;k++) {
      const a=k*Math.PI/16;
      points.push([side*(center+radius*Math.sin(a)),y,radius*(1-side*Math.cos(a))]);
    }
    if (side===1) for (let k=1;k<=4;k++) points.push([center*(1-k/2),y,2*radius]);
  }
  points.push([-landing,y,0]);
  const weights=points.slice(1).map((p,i)=>distance(points[i],p)*Math.min(1,i/3,(points.length-2-i)/3));
  const total=weights.reduce((a,b)=>a+b,0);
  let cumulative=0;
  for (let i=1;i<points.length;i++) {
    cumulative+=weights[i-1];
    points[i][1]=y+floorHeight*cumulative/total;
  }
  // Match the 10 m landing exactly, including both physical shoulders.
  const width=8*Math.cos(Math.PI/6);
  const {doc}=excavateRoute(emptyLayout(COASTAL_MAP_ID),{kind:"road",width,height:3.5,depth:4,
    resolution:2,points,rails:false,waterfall:false});
  const neighbors:[V3,V3]=[[0,y,0],[0,y+floorHeight,0]];
  doc.objects.forEach((road,i)=>{
    road.id=id+"-ramp-"+i;
    road.name="Spiral ramp · "+(i+1);
    paintHighway(road,width);
  });
  fitBendJoints(doc.objects,points,neighbors);
  return [...doc.objects,...roadEdges(points,9.6,(side,i)=>id+"-rail-"+(side<0?"in-":"out-")+i,neighbors)];
}

// Two inclined arrows on the inside face of each landing. The driver sees
// only exits that exist. Keep the markings attached to the solid parapet.
function directionSign(wall:LayoutObject,side:-1|1) {
  const x=side*.145;
  wall.parts.push({shape:"box",solid:false,color:"#1d333b",position:[x,.5,-.54],size:[.164,.88,.08]});
  function stroke(u:number,v:number,w:number,h:number,rise=0) {
    wall.parts.push({shape:"box",solid:false,color:"#fff8df",rise,
      position:[x+side*u,.5+side*v,-.6],size:[w,h,.04]});
  }
  stroke(0,0,.108,.12,.44);
  stroke(.035,.22,.041,.12);
  stroke(.053,.045,.007,.43);
}

function deck(level:number,{above,below}:ParkingRecipe) {
  const y=level*floorHeight, roof=level===above-1, id="park-"+(level<0?"b"+-level:"p"+(level+1));
  const covered=!roof || above===1;
  const label=floorName(level,above), tint=deckColors[level+2], z=-5-run/2;
  const items:LayoutObject[]=[];
  function box(key:string,piece:string,at:V3,size:V3,color:string,solid=true) {
    const item=colliderBox(id+"-"+key,piece,at,size,color,0,solid);
    item.name=label+" · "+key.replaceAll("-"," ");
    items.push(item);
  }
  function slab(key:string,piece:string,x:number,mid:number,w:number,d:number) {
    box(key,piece,[x,y-.3,mid],[w,.3,d],"#616869");
  }
  slab("landing","intersection",0,0,20,10);
  slab("aisle","road",0,z,aisle,run);
  slab("apron","garage-turn",0,front+6,half*2,12);
  box("well-edge","garage-parapet",[0,y,4.8],[20,1.1,.4],tint);
  const wall=items[items.length-1];
  if (!roof) directionSign(wall,1);
  if (level!==-below) directionSign(wall,-1);
  // Only the top and bottom landings have a closed spiral mouth.
  if (roof) box("top","garage-parapet",[9.8,y,0],[.4,1.1,10],tint);
  if (level===-below) box("bottom","garage-parapet",[-9.8,y,0],[.4,1.1,10],tint);
  if (level!==0) box("end","garage-parapet",[0,y,front+.18],[2*half,level<0?3.7:1.08,.36],tint);
  for (const side of [-1,1]) {
    const row=side<0?"W":"E";
    slab("row-"+row,"garage-apron",side*(depth+aisle)/2,z,depth,run);
    // Outboard columns keep every stall and guide post clear of the car.
    box("edge-"+row,"garage-parapet",[side*(half+.14),y,(front-5)/2],[.28,level<0?3.7:1.05,run+12],"#b6b6ad");
    box("band-"+row,"garage-fascia",[side*(half+.32),y+.73,(front-5)/2],[.12,.26,run+12],tint,false);
    for (let k=0;k<=count;k++) {
      const edge=markBay(items,id,label,side,y,z,k);
      if (covered && k%4===0) {
        box(row+"-column-"+k,"garage-column",[side*(half+.22),y,edge],[.46,3.7,.58],"#bfbdb2");
        box(row+"-collar-"+k,"garage-fascia",[side*(half+.22),y+1.48,edge],[.5,.54,.61],tint,false);
      }
    }
    if (covered) box("corner-"+row,"garage-column",[side*(half-.24),y,front+.34],[.48,3.7,.58],"#bfbdb2");
    // Frame the turn without blocking the central aisle.
    box("mouth-"+row,"garage-parapet",[side*(landing+half)/2,y,-4.8],[landing-half,1.04,.4],tint);
  }
  if (covered) {
    for (let i=0;i<8;i++) {
      const station=z-run/2+(i+.5)*run/8;
      const strip="garage-strip-"+i;
      box(strip,"pass-light",[0,y+3.55,station],[3.6,.08,.22],"#fff0ce",false);
      if (i%2===0) items.push(guidePost(id+"-"+strip,[(i%4===0?-1:1)*(half-.24),y,station]));
    }
  }
  if (!roof) items.push(...spiral(y,id));
  return {id,name:label+" · 32 bays",items};
}

function grounds({above,below}:ParkingRecipe) {
  const items:LayoutObject[]=[];
  const base=-floorHeight*below;
  // No global plane over B1 or B2. Only the footprint outside the structure
  // gets street-height ground. The lower slab closes the open ramp court.
  function land(key:string,left:number,right:number,a:number,b:number,y:number,color:string) {
    items.push(terrainPatch("park-"+key,key,[[[left,y,a],[right,y,a]],[[left,y,b],[right,y,b]]],
      color,"terrain-grid","grass"));
  }
  land("garden",-34,34,-5,34,base-.54,"#67824e");
  land("west",-70,-34,-116,70,-.12,"#779267");
  land("east",34,70,-116,70,-.12,"#779267");
  land("north",-34,34,34,70,-.12,"#779267");
  land("plaza",-34,34,-116,front,-.12,"#828d72");
  for (const side of [-1,1]) {
    const x=side*(34+half)/2;
    land(side<0?"left":"right",x-(34-half)/2,x+(34-half)/2,front,-5,-.12,"#7b9563");
    for (let k=0;k<6;k++) items.push(colliderBox("park-tree-"+side+"-"+k,"scenic-pine",
      [side*19,-.18,front+5+k*9],[3.9,7+k%3,3.9],"#39644b",0,false));
  }
  // Continuous supports lie just inside the spiral, outside its inner rail.
  for (const side of [-1,1]) for (let i=0;i<=4;i++) {
    const a=i*Math.PI/4;
    const h=(above+below-2)*floorHeight+(side===1?i:8-i)*.5+.55;
    items.push(colliderBox("park-core-"+side+"-"+i,"garage-column",
      [side*(center+7.85*Math.sin(a)),base-.54,radius-7.85*Math.cos(a)],[.72,h,.72],"#b4b4ac"));
  }
  if (below) {
    for (const side of [-1,1]) items.push(colliderBox("court-wall-"+side,"garage-retaining",
      [side*34,base-.55,14.5],[.36,1.55-base,39],"#a6a79e"));
    items.push(colliderBox("court-back","garage-retaining",[0,base-.55,34],[68,1.55-base,.36],"#a6a79e"));
    for (const side of [-1,1]) items.push(colliderBox("court-front-"+side,"garage-retaining",
      [side*22,base-.55,-5.18],[24,1.55-base,.36],"#a6a79e"));
  }
  const drive=colliderBox("park-drive","road",[0,-.3,(front-116)/2],[aisle,.3,116+front],"#50575b");
  for (const x of [-.47,0,.47]) drive.parts.push({shape:"box",solid:false,color:x?"#e3e6db":"#e3b353",
    position:[x,1.03,0],size:[.018,.06,1]});
  items.push(drive);
  return items;
}

export function parkingStructure(recipe:ParkingRecipe):WorldLayout {
  const {above,below}=recipe;
  if (!Number.isInteger(above) || above<2 || above>5 || !Number.isInteger(below) || below<0 || below>2)
    throw Error("Choose two to five levels including the roof, and up to two basements.");
  return parkingLayout(recipe);
}

// The building supplies the ceiling over the street deck. The spiral
// terminates here, but the top aisle still needs columns and lighting.
export function podiumParking(below:1|2) {
  if (below!==1 && below!==2) throw Error("Choose one or two basement levels.");
  return parkingLayout({above:1,below});
}

function parkingLayout(recipe:ParkingRecipe):WorldLayout {
  const {above,below}=recipe;
  const levels=Array.from({length:above+below},(_,i)=>deck(i-below,recipe));
  const areas=[{id:"park-site",name:"Street and courtyard",items:grounds(recipe)},...levels];
  return rebuildRails({...emptyLayout(COASTAL_MAP_ID),title:"Spiral Plaza · "+(above+below)+" levels",
    ground:false,repeat:false,objects:areas.flatMap(d=>d.items),
    groups:[{id:"site",name:"Spiral Plaza",kind:"district",parentId:null,objectIds:[]},
      ...areas.map(({id,name,items})=>({id,name,kind:"block" as const,parentId:"site",objectIds:items.map(o=>o.id)}))],
    spawns:(["red","blue"] as const).map((team,i)=>({id:"spawn-"+team+"-1",team,position:[-1.8,0,-90-i*12],yaw:0}))}).doc;
}
