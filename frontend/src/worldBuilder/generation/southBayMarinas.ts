import {strandClub} from "./strandPlan.mjs";
import {makePieceObject, pieceById, type LayoutObject, type V3} from "../document/layoutDocument.ts";
import {bayFleet, bayPose} from "../../world/southBayFleet.ts";
import {colliderBox} from "./excavation.ts";
import {mooredHarborVessel} from "./harborVessel.ts";
import {burkeKeelY, burkeWaterlineY} from "./burkeDeck.ts";

const clubs = [
  {id:"marshlight", name:"Marshlight Yacht Club", x:250, z:873, waterSide:-1},
  {id:"strand", name:"Strand Lantern Sailing Club", ...strandClub, waterSide:1},
];
const moorings = ["stage-marina-classic-wood-runabout","stage-marina-red-center-console",
  "stage-marina-flybridge-cruiser","stage-marina-blue-sail-dinghy"];

export function southBayMarinaObjects(): LayoutObject[] {
  const items: LayoutObject[] = [];
  for (const site of clubs) {
    const key = "south-bay-club-" + site.id + "-";
    const at = (out: number, dy: number, along: number): V3 =>
      [site.x + out * site.waterSide, dy, site.z + along];
    function box(id: string, label: string, piece: string, position: V3, size: V3, color: string) {
      const obj = colliderBox(key+id, piece, position, size, color);
      obj.name = site.name + " · " + label;
      items.push(obj);
      return obj;
    }
    // Access apron and the head of every spine share a deck height. The water
    // between fingers stays open even in the native collider representation.
    box("quay","quayside access","pier",at(-1,-1.6,0),[8,2.6,48],"#b8ae92");
    const cabin = box("house","harbormaster and member room","marina-office",
      at(-7,1,10),[6,3.6,13],"#d5c4a4");
    cabin.parts.push({shape:"box",position:[0,1.03,0],size:[1.2,.08,1.12],color:"#44636c"},
      {shape:"box",position:[site.waterSide*.504,.55,0],size:[.018,.48,.81],color:"#6e929a",solid:false});
    if (site.id==="strand") {
      // A piled footbridge reaches the dry verge at the Strand road. Its widened
      // eastern landing supports the clubhouse and joins the quay at deck level.
      const landing = box("landing","Silver Strand footbridge and club landing",
        "pier",at(-51,-6,6),[92,7,24],"#af9d80");
      landing.parts = [];
      function timber(x: number, y: number, z: number, w: number, h: number, d: number) {
        landing.parts.push({shape:"box",solid:true,
          position:[(x-34)/92,(y+6)/7,(z-687)/24],size:[w/92,h/7,d/24]});
      }
      timber(31,.84,681,86,.32,3);
      timber(77,.84,688.5,6,.32,20);
      for (const x of [4,18,32,46,60,72]) {
        timber(x,-2.66,680.05,.42,6.68,.42);
        timber(x,-2.66,681.95,.42,6.68,.42);
      }
      for (const x of [75,79]) for (const z of [680,688,697]) {
        timber(x,-2.66,z,.55,6.68,.55);
      }
    }
    const gap = site.id==="marshlight" ? 32 : 28;
    for (let j=0;j<2;j++) {
      const along = (j-.5)*gap;
      box("walk-"+j,"member pier "+(j+1),"pier",at(17,.36,along),[30,.64,2],"#ad9773");
      for (let k=0;k<3;k++) {
        const out = 8+k*10;
        const toward = j===0 ? -1 : 1;
        box("finger-"+j+"-"+k,"boarding finger","pier",at(out,.4,along+toward*4.7),[1,.6,7.4],"#c2aa84");
        const [x,,z] = at(out+2.7,0,along+toward*5.4);
        items.push(mooredHarborVessel(moorings[(j*3+k)%moorings.length],
          key+"berth-"+j+"-"+k,site.name+" · slip "+(j*3+k+1),x,z,0,toward===1?0:180,.64));
      }
    }
  }
  for (const route of bayFleet) {
    const {x,z,yaw} = bayPose(route,0);
    const heading = yaw*180/Math.PI;
    if (route.piece==="arleigh-burke-docked") {
      // The authored destroyer's bow faces local -Z.
      const naval = makePieceObject(pieceById(route.piece)!, route.id, route.name,
        [x,(burkeKeelY-burkeWaterlineY)*route.scale,z], heading+180);
      naval.size = naval.size.map(v=>v*route.scale) as V3;
      items.push(naval);
    } else {
      items.push(mooredHarborVessel(route.piece,route.id,route.name,x,z,0,heading,route.scale));
    }
  }
  return items;
}
