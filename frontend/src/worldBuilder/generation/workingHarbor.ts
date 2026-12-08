import { emptyLayout, makePieceObject, parseLayout, pieceById, type LayoutObject, type WorldLayout } from "../document/layoutDocument.ts";
import { terrainPatch } from "../document/terrainGrid.ts";
import { COASTAL_MAP_ID } from "./coastalMap.ts";
import { colliderBox } from "./excavation.ts";
import { harborPassengerLiner } from "./harborPassengerLiner.ts";
import { cargoQuayFreeboard, harborFleets, harborVesselFit, mooredHarborVessel } from "./harborVessel.ts";

export const workingHarborNames = {
  "cruise-terminal":"Cruise terminal", "cargo-terminal":"Container terminal",
  "fishing-harbor":"Fishing harbor", "superyacht-quay":"Superyacht quay",
} as const;
export type WorkingHarborStyle = keyof typeof workingHarborNames;

const sea = -2;
const facilities = {
  "cruise-terminal":{width:22, freeboard:3.1, building:"prefab-tricities-freight-warehouse", label:"Passenger terminal"},
  "cargo-terminal":{width:30, freeboard:cargoQuayFreeboard, building:"prefab-tricities-industrial-freight-court", label:"Freight dispatch"},
  "fishing-harbor":{width:5.6, freeboard:.8, building:"prefab-tricities-industrial-dockside-works", label:"Fishing co-op"},
  "superyacht-quay":{width:5, freeboard:.8, building:"prefab-tricities-cafe", label:"Yacht club"},
} as const;

function surface(id:string, name:string, x0:number, x1:number, z0:number, z1:number, y:number, color:string,
    ground:"firm"|"sand"="firm") {
  return terrainPatch(id,name,[[[x0,y,z0],[x1,y,z0]],[[x0,y,z1],[x1,y,z1]]],color,"terrain-grid",ground);
}

function fixture(id:string, piece:string, name:string, x:number, y:number, z:number, yaw=0) {
  const model=pieceById(piece);
  if (!model) throw Error("Missing port fixture " + piece);
  return makePieceObject(model,id,name,[x,y,z],yaw);
}

// Keep broad harbor extents in ordinary editor-sized, seam-matched tiles.
function shoreAndWater(east:number, halfWidth:number, depth:number, deck:number) {
  const pieces:LayoutObject[]=[];
  const along=Math.ceil(east/480), across=Math.ceil(halfWidth*2/480);
  for (let row=0;row<across;row++) {
    const z0=-halfWidth+row*halfWidth*2/across, z1=z0+halfWidth*2/across;
    pieces.push(surface("harbor-shore-"+row,"Port apron",-95,0,z0,z1,deck,"#a09f96"));
    const wall=colliderBox("harbor-seawall-"+row,"pier",[-.45,sea-depth,(z0+z1)/2],
      [.9,deck-sea+depth,z1-z0],"#818889");
    wall.name="Quay wall";pieces.push(wall);
    for (let col=0;col<along;col++) {
      const x0=col*east/along, x1=(col+1)*east/along, key=row+"-"+col;
      pieces.push(surface(row===0 && col===0 ? "waterfront-bed" : "harbor-bed-"+key,
        "Dredged berth and approach bed",x0,x1,z0,z1,sea-depth,"#7b8178","sand"));
      const water=colliderBox("harbor-water-"+key,"excavated-water",[(x0+x1)/2,sea-.04,(z0+z1)/2],
        [x1-x0,.04,z1-z0],"#497d84",0,false);
      water.name="Harbor approach water";pieces.push(water);
    }
  }
  return pieces;
}

// The landing crosses any space between overhanging upper gear and the much
// narrower hull alongside. Its end stays clear of the full gameplay beam.
function boardingAccess(boat:LayoutObject, zFace:number, side:number, deck:number, industrial:boolean) {
  const {profile}=harborVesselFit(boat.piece);
  // The procedural liner collides through its original stepped hull sections.
  // Use the midship section at the waterline for its boarding deck and face.
  const liner=boat.piece===harborPassengerLiner.id;
  const hull=liner ? boat.parts.find(part=>Math.abs(part.position[2])<part.size[2]/2 &&
    part.position[1]-part.size[1]/2<profile.draft/boat.size[1])! : boat.parts[0];
  const boardingBeam=liner ? hull.size[0]*boat.size[0] : profile.dimensions[0];
  const tip=boat.position[2]-side*(boardingBeam/2+.45);
  const start=zFace-side*.4;
  const x=boat.position[0], width=industrial ? 3.2 : 1.5;
  const height=boat.position[1]+(hull.position[1]+hull.size[1]/2)*boat.size[1];
  const suffix=boat.piece.replace(/^stage-/,"");
  const landing=colliderBox("harbor-landing-"+suffix,"gangway",[x,height-.22,(start+tip)/2],
    [width,.22,Math.abs(tip-start)],"#b8b9b2");
  landing.name="Midships landing · "+harborVesselFit(boat.piece).model.label;
  // Ramp along the pier with a level return at the top. The arm is attached
  // to the quay, so the vessel can leave straight ahead without crossing it.
  const inner=zFace-side*(width+.4), run=Math.max(2,Math.abs(height-deck)*10);
  const ramp=terrainPatch("harbor-ramp-"+suffix,"Boarding ramp",[Math.min(inner,start),Math.max(inner,start)].map(z=>
    [[x-width/2-run,deck+.025,z],[x-width/2,height,z]]),"#b5b4ac","terrain-grid","firm");
  const turn=colliderBox("harbor-ramp-head-"+suffix,"gangway",[x,height-.22,(inner+start)/2],
    [width,.22,Math.abs(inner-start)],"#b8b9b2");
  turn.name="Boarding ramp head";
  return [ramp,turn,landing];
}

export function workingHarbor(style:WorkingHarborStyle, seed:number):WorldLayout {
  if (!Object.hasOwn(workingHarborNames,style) || !Number.isInteger(seed) || seed<0 || seed>0xffffffff)
    throw Error("Choose a harbor style and a whole seed from 0 to 4294967295.");
  const fleet=harborFleets[style], {width, freeboard, building, label}=facilities[style];
  const industrial=style==="cargo-terminal" || style==="cruise-terminal", deck=sea+freeboard;
  const fits=fleet.map(harborVesselFit);
  const longest=Math.max(...fits.map(f=>f.length)), widest=Math.max(...fits.map(f=>f.beam));
  const depth=Math.ceil(Math.max(...fits.map(f=>f.profile.draft))+Math.max(2,longest*.014));
  const count=Math.ceil(fleet.length/2), pitch=width+2*widest+Math.max(18,longest*.65);
  const halfWidth=Math.ceil((count-1)*pitch/2 + width/2 + widest + Math.hypot(longest,widest)*.68 + 20);
  const east=Math.ceil(longest*2.75+36), shore=shoreAndWater(east,halfWidth,depth,deck);
  const roadEnd=Math.min(halfWidth,(count-1)*pitch/2+85);
  const access=surface("harbor-service-road","Port access road",-79,-69,-roadEnd,roadEnd,deck+.035,"#606364");
  access.terrain!.traffic="two-way";
  const yard:LayoutObject[]=[access];
  const seedSide=seed%2===0 ? 1 : -1;
  const officeZ=seedSide*(style==="cruise-terminal" ? 50 : industrial ? 36 : 3);
  yard.push(fixture("harbor-building",building,label,-39,deck,officeZ,style==="cruise-terminal" ? 0 : 90));
  const groups=[{id:"waterfront-shore",name:"Shore, harbor water and dredged approaches",pieces:shore},
    {id:"harbor-access",name:"Port access and shore facilities",pieces:yard}];
  for (let j=0;j<count;j++) {
    const z=(j-(count-1)/2)*pitch, pieces:LayoutObject[]=[];
    const pair=fleet.slice(j*2,j*2+2);
    const length=Math.max(...pair.map(id=>harborVesselFit(id).length));
    const setback=Math.max(8,length*.13), pierLength=length+2*setback;
    const number=j+1, name=(industrial ? "Terminal pier " : "Service pier ")+number;
    const pier=colliderBox("harbor-pier-"+number,"pier",[pierLength/2,deck-1.15,z],[pierLength,1.15,width],"#aa9e89");
    pier.name=name;
    for (const side of [-1,1]) pier.parts.push({shape:"box",position:[0,.6,side*.492],
      size:[1,.38,.016],color:"#3d4d55",solid:false});
    pieces.push(pier);
    const lane=surface("harbor-approach-"+number,"Pier access lane",-69,0,z-width*.42,z+width*.42,
      deck+.035,industrial?"#737578":"#aca99b");
    yard.push(lane);
    for (const [k,id] of pair.entries()) {
      const side=(k===0?1:-1)*seedSide, fit=harborVesselFit(id);
      const x=setback+fit.length/2, face=z+side*width/2;
      const gap=industrial ? 1.6 : .95;
      const boat=mooredHarborVessel(id,"marina-moored-"+id.replace(/^stage-/,""),name+" · "+fit.model.label,
        x,face+side*(gap+fit.beam/2),sea,90);
      pieces.push(boat,...boardingAccess(boat,face,side,deck,industrial));
      for (const end of [-1,1]) pieces.push(fixture("harbor-tie-"+id.replace(/^stage-/,"")+"-"+(end<0?"aft":"fore"),
        "stage-prop-133","Mooring bollard",x+end*fit.length*.42,deck,face-side*.68,90));
    }
    groups.push({id:"harbor-wharf-"+number,name,pieces});
  }
  if (style==="cargo-terminal") {
    for (let i=0;i<3;i++) for (let j=0;j<2;j++) yard.push(fixture("harbor-freight-"+i+"-"+j,"stage-prop-108",
      "Container stack",-15-i*15,deck,-seedSide*(25+7*j),90));
    yard.push(fixture("harbor-lift","prefab-tricities-industrial-prop-forklift","Quayside forklift",-15,deck,-seedSide*14,90));
  } else if (style==="cruise-terminal") {
    yard.push(fixture("harbor-luggage","stage-prop-12","Baggage trolley",-18,deck,seedSide*14));
    yard.push(fixture("harbor-shelter","stage-prop-139","Passenger pickup shelter",-64,deck,seedSide*22,90));
  } else if (style==="fishing-harbor") {
    yard.push(fixture("harbor-pallet","stage-prop-198","Fish landing pallet",-8,deck,0),
      fixture("harbor-trolley","stage-prop-89","Co-op trolley",-12,deck,4));
  } else {
    for (const [i,z] of [-12,6,22].entries()) yard.push(fixture("harbor-palm-"+i,"coastal-feather-palm",
      "Yacht club promenade palm",-13,deck,z,(seed%360+110*i)%360));
  }
  return parseLayout({...emptyLayout(COASTAL_MAP_ID),title:workingHarborNames[style],repeat:false,ground:false,
    spawns:[{id:"spawn-red-1",team:"red",position:[-76,deck+.05,-15],yaw:0},
      {id:"spawn-blue-1",team:"blue",position:[-72,deck+.05,15],yaw:180}],
    objects:groups.flatMap(g=>g.pieces),groups:groups.map(g=>({id:g.id,name:g.name,kind:"district",parentId:null,
      objectIds:g.pieces.map(o=>o.id)}))});
}
