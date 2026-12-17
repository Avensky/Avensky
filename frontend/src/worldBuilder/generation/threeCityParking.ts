import {footprint, parseLayout, type LayoutObject, type V3, type WorldLayout} from "../document/layoutDocument.ts";
import {terrainPatch} from "../document/terrainGrid.ts";
import {colliderBox} from "./excavation.ts";
import {threeCityBuildings} from "./threeCityBuildings.ts";

// Surveyed rear-alley curb cuts; each trench lies between the existing through
// alley and the rear building walls. The sidewalk and alley keep their surface.
const sites = [
  {id:"ash", name:"Ash Street P1", block:"C2-A2", streetX:-1480, alleyZ:-21.5},
  {id:"magnolia", name:"Magnolia Street P1", block:"C2-D3", streetX:-1090, alleyZ:81.5},
] as const;
type Site = typeof sites[number];
type Box = {x:number; y:number; z:number; w:number; h:number; d:number; color:string; solid:boolean};
const level=-4.25, stall=2.8, depth=5.5, aisle=6.4;
const markedBay=(id:string, label:string, at:V3, side:number,width=stall,color="#fff2bf")=>{
  const bay=colliderBox(id,"parking-bay",at,[width,.02,depth],color,side>0?0:180,false);
  bay.name=label;
  // Each object remains an independent native parking target. Its three lines
  // mark the back and sides while leaving the entrance open toward the aisle.
  bay.parts=[[-.48,0,.028,1],[.48,0,.028,1],[0,.475,1,.018]].map(([x,z,w,d])=>({
    shape:"box",position:[x,.5,z],size:[w,1,d],solid:false,
  }));
  return bay;
};
export const residentBayId=(id:string)=>"resident-bay-"+id;

export function threeCityParkingAssignment(objects:readonly LayoutObject[],buildingId:string) {
  const bay=objects.find(o=>o.id===residentBayId(buildingId) && o.piece==="parking-bay");
  if (!bay) return null;
  const facilities=[...sites.map(site=>({name:site.name, floor:"resident-"+site.id+"-aisle",ramp:"resident-"+site.id+"-ramp"})),
    {name:"Works Plaza P1",floor:"p1-floor",ramp:"p1-ramp-0"}];
  const corners=footprint(bay);
  for (const site of facilities) {
    const floor=objects.find(o=>o.id===site.floor && o.piece==="parking-structure" && o.solid);
    if (!floor || Math.abs(floor.position[1]+floor.size[1]-bay.position[1])>.10) continue;
    const rad=floor.yaw*Math.PI/180, c=Math.cos(rad), s=Math.sin(rad);
    if(!corners.every(([x,z])=>{
      const dx=x-floor.position[0],dz=z-floor.position[2];
      return Math.abs(c*dx-s*dz)<=floor.size[0]/2+.02 && Math.abs(s*dx+c*dz)<=floor.size[2]/2+.02;
    })) continue;
    const ramp=objects.find(o=>o.id===site.ramp && o.solid);
    if(!ramp?.terrain || ramp.terrain.columns!==2) return null;
    const points=ramp.terrain.points, angle=ramp.yaw*Math.PI/180, cr=Math.cos(angle), sr=Math.sin(angle);
    const row=(i:number):V3=>{
      const local=points[i].map((v,k)=>(v+points[i+1][k])*ramp.size[k]/2);
      return [ramp.position[0]+cr*local[0]+sr*local[2],ramp.position[1]+local[1],
        ramp.position[2]-sr*local[0]+cr*local[2]];
    };
    const bottom=row(points.length-2);
    // The stock P1 aisle and the resident aisles meet the west edge of their
    // floors. Check in floor-local coordinates so a moved/rotated basement
    // cannot claim an unrelated bay or point drivers at a disconnected ramp.
    const dx=bottom[0]-floor.position[0], dz=bottom[2]-floor.position[2];
    if(Math.abs(c*dx-s*dz+floor.size[0]/2)>.14 || Math.abs(s*dx+c*dz)>.14 || Math.abs(bottom[1]-floor.position[1]-floor.size[1])>.1) return null;
    const garage=site.name, entrance=row(0);
    return {bayId:bay.id,bayName:bay.name,position:bay.position,garage,entrance};
  }
  return null;
}

function compound(id:string, name:string, boxes:Box[], piece="parking-structure") {
  const bounds=(a:"x"|"y"|"z",d:"w"|"h"|"d")=>[
    Math.min(...boxes.map(b=>b[a]-b[d]/2)),Math.max(...boxes.map(b=>b[a]+b[d]/2)),
  ];
  const [x0,x1]=bounds("x","w"),[y0,y1]=bounds("y","h"),[z0,z1]=bounds("z","d");
  const obj=colliderBox(id,piece,[(x0+x1)/2,y0,(z0+z1)/2],[x1-x0,y1-y0,z1-z0],boxes[0].color);
  obj.name=name;
  obj.parts=boxes.map(b=>({shape:"box",position:[(b.x-obj.position[0])/obj.size[0],(b.y-y0)/obj.size[1],(b.z-obj.position[2])/obj.size[2]],
    size:[b.w/obj.size[0],b.h/obj.size[1],b.d/obj.size[2]],color:b.color,solid:b.solid}));
  return obj;
}

function garage(site:Site,ids:string[]) {
  const {streetX,alleyZ}=site, z=alleyZ-7.5, id="resident-"+site.id;
  // Surface entries use the existing dropped curb. The half-width widens
  // from 1.72 at the crossing to 3.2 at the ramp. Ease both changes of grade.
  const sections=[
    [0,0,.057,1.72],[5,0,.06,1.72],[10,0,.083,1.72],[14,-1,.095,2.1],
    [20,-5,.095,2.8],[26,-7.5,.095,3.2],[29,-7.5,-.055,3.2],
    [67,-7.5,level+.15,3.2],[70,-7.5,level,3.2],
  ];
  const ramp=terrainPatch(id+"-ramp",site.name+" · entrance ramp",
    sections.map(([x,offset,y,half])=>[[streetX+x,y,alleyZ+offset+half],[streetX+x,y,alleyZ+offset-half]]),
    "#666c6f","terrain-grid","firm");
  const first=streetX+70, last=first+8+Math.ceil(ids.length/2)*stall;
  const wide=aisle+2*depth+1;
  const lower=colliderBox(id+"-aisle","parking-structure",[(first+last)/2,level-.20,z],[last-first,.20,wide],"#70787c");
  lower.name=site.name+" · parking floor";
  const bays=ids.map((building,i)=>{
    const side=i%2===0?1:-1;
    return markedBay(residentBayId(building),site.name+" · "+String(i+1).padStart(2,"0"),
      [first+4+(Math.floor(i/2)+.5)*stall,level+.003,z+side*(aisle+depth)/2],side);
  });
  const boxes:Box[]=[];
  const box=(x:number,y:number,bz:number,w:number,h:number,d:number,color:string,solid=true)=>
    boxes.push({x,y,z:bz,w,h,d,color,solid});
  for (const side of [-1,1]) {
    // Concrete retaining walls physically guard each side of the intake.
    box(streetX+48,-2,z+side*3.35,44,4.6,.25,"#7c8485");
    box((first+last)/2,level+2,z+side*(wide+.2)/2,last-first,4,.2,"#808486");
    // Closed wall at the basement entry either side of the ramp mouth.
    box(first-.1,level+1.90,z+side*(wide/2+aisle/2)/2,.2,3.8,wide/2-aisle/2,"#8e9697");
    box((first+last)/2,-.50,z+side*3.2,last-first-2,.08,.30,"#eee6cd",false);
  }
  box(last+.1,level+2,z,.2,4,wide,"#92989c");
  box((first+last)/2,-.405,z,last-first,.16,wide,"#989d9e");
  return [ramp,lower,compound(id+"-shell",site.name+" · walls and ceiling",boxes),...bays];
}

// Installed district ground is made of flat rectangular 2x2 tiles. Keep the
// exact elevation and undisturbed footprint outside the opening (even when
// it spans a tile boundary). Never carve a street, a roof or an arbitrary mesh.
function carveGround(tile:LayoutObject,site:Site) {
  if (!(tile.id.startsWith("new-ground-") || tile.id.startsWith("landform-")) || !tile.terrain) return [tile];
  const [x,y,z]=tile.position, [w,,d]=tile.size;
  const left=x-w/2,right=x+w/2,near=z-d/2,far=z+d/2;
  const x0=Math.max(left,site.streetX+26), x1=Math.min(right,site.streetX+70);
  const z0=Math.max(near,site.alleyZ-7.5-3.46), z1=Math.min(far,site.alleyZ-7.5+3.46);
  if (x1<=x0 || z1<=z0) return [tile];
  if (tile.yaw!==0 || tile.terrain.columns!==2 || tile.terrain.points.length!==4 ||
    tile.terrain.points.some(p=>p[1]!==0 || Math.abs(p[0])!==.5 || Math.abs(p[2])!==.5))
    throw Error("Survey the basement opening on "+tile.name+" before cutting this terrain.");
  const pieces:LayoutObject[]=[];
  for (const [a,b,c,e] of [[left,x0,near,far],[x1,right,near,far],[x0,x1,near,z0],[x0,x1,z1,far]]) {
    if (b-a<.02 || e-c<.02) continue;
    pieces.push({...tile,id:pieces.length?tile.id+"-"+site.id+"-"+pieces.length:tile.id,
      position:[(a+b)/2,y,(c+e)/2],size:[b-a,tile.size[1],e-c]});
  }
  return pieces;
}

// Rear-court visitor spaces are perpendicular to a widened apron behind the
// homes. The pedestrian path to each front door stays on the street side.
function visitorLot(alley:LayoutObject, block:string, occupants: LayoutObject[]) {
  const [alleyX,,z]=alley.position, boxes:Box[]=[];
  const hulls=occupants.filter(o=>o.model || o.name==="sidewalk" || o.piece==="street-tree" || o.piece==="harbor-bin")
    .map(o=>footprint(o)).map(p=>({x0:Math.min(...p.map(q=>q[0])),x1:Math.max(...p.map(q=>q[0])),
      z0:Math.min(...p.map(q=>q[1])),z1:Math.max(...p.map(q=>q[1]))}));
  // Try rear frontage only, beyond the underground intake in the host
  // blocks. Include a metre of clearance around paths and building facades.
  const offset=Array.from({length:33},(_,i)=>15+i).find(i=>hulls.every(h=>
    h.x1<alleyX+i-9 || h.x0>alleyX+i+9 || h.z1<z-13.6 || h.z0>z-.75));
  if(offset===undefined) throw Error("No clear rear court in "+block);
  const x=alleyX+offset;
  const box=(cx:number,cy:number,cz:number,w:number,h:number,d:number,color:string,solid:boolean)=>
    boxes.push({x:cx,y:cy,z:cz,w,h,d,color,solid});
  // The boxes overlap the concrete edge of the level service alley by 5 cm.
  box(x,.025,z-4.65,16,.12,5.8,"#73797a",true);
  box(x,.025,z-9.9,16,.12,5.4,"#73797a",true);
  // The west end has a wider visitor bay and a separate clear striped
  // transfer strip adjacent to it. No paint has a physical collider.
  for (let i=0;i<8;i++) box(x-3.15,.092,z-12.1+i*.63,1.18,.024,.10,"#b4d9e6",false);
  const court=compound("resident-visitors-"+block,"Resident visitors · "+block,boxes,"garage-apron");
  const rows=[{offset:-5.7,width:3.6}, {offset:-1,width:2.8}, {offset:1.8,width:2.8}, {offset:4.6,width:2.8}];
  const bays=rows.map(({offset,width},i)=>markedBay("visitor-bay-"+block+"-"+(i+1),
    "Visitors · "+block+" · "+(i===0?"Wide access":String(i+1)),[x+offset,.088,z-9.85],-1,width,
    i===0?"#9dddeb":"#eee7d4"));
  return [court,...bays];
}

export function installThreeCityParking(base: WorldLayout): WorldLayout {
  if (base.map_id!=="american_three_cities") throw Error("Choose the Three Cities map.");
  const addresses=threeCityBuildings(base).filter(b=>b.playerProperty);
  if (base.objects.some(o=>o.id.startsWith("resident-"))) {
    const installed=new Set(base.objects.map(o=>o.id));
    const required=sites.flatMap(s=>["ramp","aisle","shell"].map(part=>"resident-"+s.id+"-"+part));
    for(const block of new Set(addresses.filter(b=>b.residential).map(b=>b.blockId))) {
      required.push("resident-visitors-"+block,...[1,2,3,4].map(i=>"visitor-bay-"+block+"-"+i));
    }
    if(required.some(id=>!installed.has(id)) ||
      addresses.some(b=>!threeCityParkingAssignment(base.objects,b.id))) {
      throw Error("Incomplete Three Cities parking installation. Restore the original district or repair its missing facilities.");
    }
    return base;
  }
  const additions=new Map<string,LayoutObject[]>();
  const add=(block:string,objects:LayoutObject[])=>additions.set(block,[...additions.get(block)??[],...objects]);
  const bySite=sites.map(()=>[] as string[]);
  for (const b of addresses) {
    if (b.blockId==="C3-C2") {
      // Use the center of an existing stripe pair. P1's marked row has a
      // concrete backstop beside the columns and faces the original ramp aisle.
      add("C3-D2",[markedBay(residentBayId(b.id),"Works Plaza P1 · 21",[1632.375,-5.937,-31.75],-1)]);
    } else {
      const [x,,z]=b.object.position;
      const distance=(s:Site)=>Math.hypot(x-s.streetX-10,z-s.alleyZ);
      const index=distance(sites[0])<=distance(sites[1])?0:1;
      bySite[index].push(b.id);
    }
  }
  sites.forEach((s,i)=>add(s.block,garage(s,bySite[i].sort())));
  // Two garage blocks have a full underground intake just beside the alley.
  // Use their upper courts beyond the ramp mouth too; all nine residential
  // blocks retain an unbroken drive from either end along the alley itself.
  const blocks=new Set(addresses.filter(b=>b.residential).map(b=>b.blockId));
  const alleyNames=new Map<string,string>();
  const groups=base.groups??[], byId=new Map(base.objects.map(o=>[o.id,o]));
  for(const block of blocks) {
    const group=groups.find(g=>g.id===block);
    const occupants=group?.objectIds.map(id=>byId.get(id)!)??[];
    const alley=occupants.find(o=>o.name==="alley");
    if(!alley) throw Error("Missing residential access alley in "+block);
    alleyNames.set(alley.id,"Resident alley · "+block);
    add(block,visitorLot(alley,block,occupants));
  }
  const replacements=new Map<string,string[]>();
  const objects=base.objects.flatMap(o=>{
    if (alleyNames.has(o.id)) return [{...o,name:alleyNames.get(o.id)!}];
    let tiles=[o];
    for (const s of sites) tiles=tiles.flatMap(t=>carveGround(t,s));
    if (tiles.length!==1 || tiles[0]!==o) replacements.set(o.id,tiles.map(t=>t.id));
    return tiles;
  });
  return parseLayout({...base,objects:[...objects,...[...additions.values()].flat()],
    groups:groups.map(g=>({...g,objectIds:[...g.objectIds.flatMap(id=>replacements.get(id)??[id]),
      ...additions.get(g.id)?.map(o=>o.id)??[]]}))});
}
