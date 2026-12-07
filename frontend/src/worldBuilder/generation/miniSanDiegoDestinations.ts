import { makePieceObject, pieceById, type LayoutObject, type V3 } from "../document/layoutDocument.ts";
import { colliderBox } from "./excavation.ts";
import { geo } from "./miniSanDiegoGeo.ts";
import { airfieldTerminalPieces } from "./airfieldScenery.ts";
import { pondGarden } from "./parkPond.ts";
import { CARRIER } from "./harborPieces.ts";

export type Rect = {x0:number;x1:number;z0:number;z1:number};
export type Site = {x:number;z:number;w:number;d:number;yaw:number;y:number};

export function local(site: Site, u: number, v: number): [number,number] {
  const a = site.yaw*Math.PI/180;
  return [site.x + u*Math.cos(a) + v*Math.sin(a),site.z - u*Math.sin(a) + v*Math.cos(a)];
}
export function clearance(s: Site, x: number, z: number) {
  const a=s.yaw*Math.PI/180, dx=x-s.x,dz=z-s.z;
  return Math.hypot(Math.max(0,Math.abs(dx*Math.cos(a)-dz*Math.sin(a))-s.w/2),
    Math.max(0,Math.abs(dx*Math.sin(a)+dz*Math.cos(a))-s.d/2));
}
export function catalogPiece(id:string, piece:string, at:V3, yaw=0, scale=1) {
  const definition=pieceById(piece);
  if (!definition) throw Error("Missing San Diego catalog piece "+piece);
  const item=makePieceObject(definition,id,definition.label,at,yaw);
  item.size=item.size.map(v=>v*scale) as V3;
  return item;
}

export function laidLot(id:string, name:string, s:Site, rows=2) {
  const base=colliderBox(id+"-apron","garage-apron",[s.x,s.y-.22,s.z],[s.w,.22,s.d],"#62666a",s.yaw);
  base.name=name+" · parking aisle";
  const objects=[base], count=Math.floor((s.w-4)/2.9);
  for(const side of rows===2?[-1,1]:[-1]){
    for(let i=0;i<count;i++){
      const u=(i-(count-1)/2)*2.9, v=side*(s.d/2-2.9), [x,z]=local(s,u,v);
      const bay=colliderBox(id+"-bay-"+(side<0?"n":"s")+i,"parking-bay",[x,s.y+.008,z],
        [2.9,.02,5.3],"#e4dece",s.yaw+(side<0?180:0),false);
      // Return poses use the bay pivot. The stripes sit outside the car.
      bay.parts[0].position=[-.49,.5,0]; bay.parts[0].size=[.034,1,1];
      bay.parts.push({shape:"box",position:[0,.5,.49],size:[1,1,.018],solid:false});
      if(i===0||i===count-1)bay.parts.push({shape:"box",position:[.49,.5,0],size:[.034,1,1],solid:false});
      bay.name=name+" · "+(side<0?"N":"S")+(i+1);
      objects.push(bay);
    }
  }
  return objects;
}

export function garage(entry: V3) {
  const [x,y,z]=entry, id="sd-market-garage", width=26, length=69, level=y-4.6;
  const objects:LayoutObject[]=[];
  function slab(key:string,piece:string,x0:number,x1:number,z0:number,z1:number,top:number,h:number,color:string){
    const item=colliderBox(id+"-"+key,piece,[x+(x0+x1)/2,top-h,z+(z0+z1)/2],[x1-x0,h,z1-z0],color);
    objects.push(item); return item;
  }
  const bottom=level-.38;
  // One open mouth, two flat transition landings and a crowned podium.
  // The B1 floor meets the lowest ramp chord along the whole eight-metre seam.
  const ramp=[[0,0],[3,0],[8,-.35],[30,-4.25],[35,-4.6],[37,-4.6]];
  for(let i=1;i<ramp.length;i++){
    const [a,h0]=ramp[i-1],[b,h1]=ramp[i];
    const deck=slab("ramp-"+i,"garage-apron",a,b,-4,4,y+(h0+h1)/2,.23,"#5b6265");
    deck.name="Market garage · ramp to B1";
    const rise=h1-h0, envelope=Math.max(.23,Math.abs(rise)/3.8);
    deck.size[1]=envelope;
    deck.parts[0]={shape:"box",position:[0,.115/envelope,0],size:[1,.23/envelope,1],rise:rise/envelope,solid:true};
    for(const edge of [-.47,.47])deck.parts.push({shape:"box",position:[0,.237/envelope,edge],
      size:[1,.01/envelope,.016],rise:rise/envelope,color:"#f2c667",solid:false});
  }
  for(const side of [-1,1]){
    const [lo,hi]=side<0?[-13,-4]:[4,13];
    slab("walk-"+side,"sidewalk",0,37,lo,hi,y,.32,"#b4a999");
    slab("ramp-wall-"+side,"garage-retaining",0,37,side*4.16-.13,side*4.16+.13,y+.36,y+.36-bottom,"#b7afa0");
  }
  const deckSite={x:x+53,y:level,z,w:32,d:26,yaw:0};
  objects.push(...laidLot(id+"-b1","Market garage B1",deckSite));
  slab("roof","garage-podium",37,69,-13,13,y,.32,"#c1b5a1");
  slab("east","garage-retaining",68.7,69,-13,13,y,y-bottom,"#aca99c");
  for(const side of [-1,1]) {
    const [start,end]=side<0?[-13,-4.3]:[4.3,13];
    slab("portal-wing-"+side,"garage-retaining",37,37.25,start,end,y,y-bottom,"#b2afa4");
    slab("wall-"+side,"garage-retaining",37,69,side*12.82-.14,side*12.82+.14,y,y-bottom,"#b2afa4");
    for(let i=0;i<3;i++){
      const col=slab("column-"+side+"-"+i,"garage-column",42.67+i*10.15,43.03+i*10.15,side*9-.24,side*9+.24,y-.32,y-.32-level,"#aea99b");
      col.parts.push({shape:"box",position:[0,.29,0],size:[1.05,.09,1.05],color:"#e3ac43",solid:false});
    }
  }
  for(let i=0;i<4;i++) {
    const lamp=slab("light-"+i,"pass-light",39+i*8,42+i*8,-.14,.14,y-.36,.06,"#ffecd0");
    lamp.solid=false; lamp.parts[0].solid=false;
  }
  objects.push(catalogPiece(id+"-booth","stage-prop-47",[x+4,y,z-6.3],90));
  const cutout={x0:x,x1:x+length,z0:z-width/2,z1:z+width/2};
  const site={x:x+length/2,y,z,w:length,d:width,yaw:0};
  return {site,cutout,objects};
}

export function garden(id:string,kind:"duck"|"park",s:Site) {
  const objects=pondGarden(kind);
  for(const item of objects) {
    item.id="scene-sd-"+id+"-"+item.id;
    item.position=[s.x+item.position[0],s.y+item.position[1],s.z+item.position[2]];
  }
  const cutout={x0:s.x-s.w/2,x1:s.x+s.w/2,z0:s.z-s.d/2,z1:s.z+s.d/2};
  return {objects,cutout};
}

export function airfield(entry:V3) {
  const west=geo(-117.2091,32.73865), east=geo(-117.1774,32.73095);
  const dx=east.x-west.x,dz=east.z-west.z,length=Math.hypot(dx,dz);
  const r:Site={x:(east.x+west.x)/2,z:(east.z+west.z)/2,y:entry[1],
    yaw:-Math.atan2(dz,dx)*180/Math.PI,w:length,d:25};
  const objects:LayoutObject[]=[], sites:Site[]=[r];
  const parts=airfieldTerminalPieces();
  function fit(source:LayoutObject,key:string,u:number,v:number,y:number,yaw:number,scale:number) {
    const [x,z]=local(r,u,v); source.id="sd-air-"+key;
    source.position=[x,r.y+y,z]; source.yaw+=r.yaw+yaw;
    source.size=source.size.map(n=>n*scale) as V3;
    objects.push(source); return source;
  }
  const runway=fit(parts.find(o=>o.piece==="runway")!,"runway",0,0,-.24,90,1);
  runway.name="Lindbergh Field · runway 09/27"; runway.size=[r.d,.24,r.w];
  // Runway lights stay with the pavement as a single editable assembly.
  for(const side of [-1,1])for(let i=0;i<=20;i++)
    runway.parts.push({shape:"box",position:[side*.49,1.15,(i-10)*.049],size:[.012,.42,.0012],color:i<2||i>18?"#c67854":"#e6e9d1",solid:false});
  const a=r.yaw*Math.PI/180;
  const entryU=(entry[0]-r.x)*Math.cos(a)-(entry[2]-r.z)*Math.sin(a);
  const entryV=(entry[0]-r.x)*Math.sin(a)+(entry[2]-r.z)*Math.cos(a);
  const terminalU=entryU-12,terminalV=entryV-12;
  // Extend the apron from the terminal to the south runway shoulder.
  const [ax,az]=local(r,terminalU,(entryV+11)/2);
  const apron:Site={x:ax,z:az,y:r.y,w:116,d:Math.max(4,entryV-11),yaw:r.yaw};
  sites.push(apron);
  const base=colliderBox("sd-air-terminal-apron","apron",[ax,r.y-.23,az],
    [apron.w,.23,apron.d],"#9a9991",r.yaw);
  base.name="Terminal apron and taxi access"; objects.push(base);
  for(let i=0;i<5;i++)fit(parts.find(o=>o.id==="concourse-"+i)!,"hall-"+i,terminalU+(i-2)*13,terminalV,0,180,.72);
  for(let i=0;i<2;i++)fit(parts.find(o=>o.id==="airliner-"+i)!,"jet-"+i,terminalU+(i*2-1)*18,terminalV-21,1.15,180,.66);
  fit(parts.find(o=>o.piece==="control-tower")!,"tower",terminalU+48,terminalV-8,0,0,.72);
  const [lx,lz]=local(r,entryU+35,entryV+2);
  const lot={x:lx,z:lz,y:r.y,w:29,d:20,yaw:r.yaw};
  objects.push(...laidLot("sd-air-parking","Terminal short stay",lot));sites.push(lot);
  return {sites,objects};
}

export function museumQuay(entry:V3, waterLevel:number) {
  const mooring=geo(-117.1776,32.71378), scale=.40;
  const berthX=Math.min(mooring.x,entry[0]-pieceById(CARRIER)!.size[2]*scale/2-12);
  const carrier=catalogPiece("sd-museum-carrier",CARRIER,[berthX,waterLevel+11*scale,mooring.z+9],89,scale);
  carrier.name="Museum berth · Big E, retired carrier";
  const width=Math.max(8,entry[0]-(berthX+carrier.size[2]*.17));
  const pier=colliderBox("sd-museum-pier","pier",[entry[0]-width/2,entry[1]-.56,entry[2]-10],
    [width,.56,7],"#bcae95");
  pier.name="Broadway Pier · carrier overlook";
  const objects=[carrier,pier];
  for(const [i,u] of [.25,.53,.82].entries()){
    const x=entry[0]-width*u;
    objects.push(catalogPiece("sd-museum-bench-"+i,"stage-prop-166",[x,entry[1],entry[2]-12],180));
    objects.push(catalogPiece("sd-museum-cleat-"+i,"stage-prop-133",[x,entry[1],entry[2]-6.9],0,.75));
  }
  objects.push(catalogPiece("sd-museum-viewer","stage-prop-23",[entry[0]-width+3,entry[1],entry[2]-10],90));
  return objects;
}
