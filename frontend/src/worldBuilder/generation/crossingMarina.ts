import { pieceById, type LayoutObject, type V3 } from "../document/layoutDocument.ts";
import { mooredYacht } from "./airfieldScenery.ts";
import { colliderBox } from "./excavation.ts";

const sea=-8, deck=sea+1.16, quay=-.12, shore=-252, spine=-161, mid=644;
const steel="#405461", timber="#b28b68", cream="#f1e6cc", teal="#207177", amber="#eda74c";

// Coordinates are local metres. Each board, fender and handrail stays attached
// to the editable structure. The primary box carries walking and tire contact.
function add(o:LayoutObject,center:V3,size:V3,color:string,solid=false,rise=0) {
  const unit=(v:V3)=>v.map((n,i)=>n/o.size[i]) as V3;
  o.parts.push({shape:"box",position:unit(center),size:unit(size),color,solid,
    ...(rise?{rise:rise/o.size[1]}:{})});
}

function gangway(items:LayoutObject[]) {
  const length=spine-3-shore, drop=deck-quay, x=shore+length/2;
  const ramp=colliderBox("marina-gangway","gangway",[x,(quay+deck)/2-.28,mid],[length,3.2,4],timber);
  ramp.name="Marina · shore gangway";
  ramp.parts=[];
  add(ramp,[0,.14,0],[length,.28,4],timber,true,drop);
  for(const side of [-1,1]){
    const z=side*1.94;
    add(ramp,[0,.21,z],[length,.52,.16],steel,true,drop);
    add(ramp,[0,1.32,z],[length,.11,.12],cream,true,drop);
    add(ramp,[0,.86,z],[length,.07,.07],steel,false,drop);
    for(let i=-11;i<=11;i++)add(ramp,[i*4,.84+i*4/length*drop,z],[.1,.85,.1],steel);
  }
  items.push(ramp);
  // Float-supported intermediate bents leave the bed depth independent.
  for(const i of [-1,0,1]){
    const top=ramp.position[1]+i*drop/4;
    const h=top-(sea+.52);
    const bent=colliderBox("marina-bent-"+i,"gangway-float",[x+i*length/4,sea-.6,mid],[3,h+1.12,6],steel);
    bent.name="Gangway · pontoon support";
    bent.parts=[];
    add(bent,[0,.56,0],[3,1.12,6],steel,true);
    for(const side of [-1,1])add(bent,[0,1.12+(h-.32)/2,1.55*side],[.36,h-.32,.36],cream,true);
    add(bent,[0,h+1.12-.16,0],[.45,.32,4.4],steel,true,drop/length*.45);
    items.push(bent);
  }
}

function docks(items:LayoutObject[]) {
  const dock=colliderBox("marina-spine","pier",[spine,deck-1.4,mid],[6,1.4,120],"#ab8665");
  dock.name="Marina · main pontoon";
  for(const side of [-1,1]){
    add(dock,[side*2.95,.96,0],[.19,.64,120],steel);
    add(dock,[side*2.62,1.42,0],[.12,.025,120],cream);
    add(dock,[0,1.08,side*60],[6,.46,.25],teal);
  }
  items.push(dock);
  for(const side of [-1,1]){
    for(const [i,z] of [600,622,644,666,688].entries()){
      if(side<0 && z===mid)continue; // Clear landing at the foot of the gangway.
      const key=(side<0?"west-":"east-")+(i+1), x=spine+side*14;
      const arm=colliderBox("marina-finger-"+key,"pier",[x,deck-1.4,z],[22,1.4,2],timber);
      arm.name="Slip · "+key;
      add(arm,[10.94*side,.92,0],[.25,.65,2.14],steel);
      // Power pedestal and corner bollards. Leave the centre of each slip open.
      add(arm,[-9.9*side,1.92,.75],[.42,1.04,.34],cream,true);
      add(arm,[-9.9*side,2.47,.75],[.46,.13,.38],i%2?amber:teal);
      for(const sign of [-1,1]){
        add(arm,[0,.98,sign],[22,.6,.16],steel);
        add(arm,[10.4*side,1.35,.79*sign],[.34,1.65,.34],steel,true);
        add(arm,[10.4*side,2.22,.79*sign],[.38,.12,.38],cream);
        add(arm,[3*side,1.51,.75*sign],[.4,.22,.2],steel);
        if((i+side+sign)%3===0)continue;
        const yacht=mooredYacht("marina-boat-"+key+"-"+(sign<0?1:2),x,z+sign*4.6,sea,
          [teal,"#b5553f",steel][i%3],90*side);
        yacht.name="Motor yacht · "+key;
        items.push(yacht);
      }
      items.push(arm);
    }
  }
}

function quayside(items:LayoutObject[]) {
  const apron=colliderBox("marina-quay","sidewalk",[shore-12,quay-.3,mid],[24,.3,124],"#b9b3a4");
  apron.name="Marina · promenade";
  items.push(apron);
  for(const side of [-1,1]){
    const wall=colliderBox("marina-quay-wall-"+side,"quay-wall",[shore+.32,sea-2,mid+side*32],[.64,10.4,60],"#8e908b");
    wall.name="Marina · sea wall";
    add(wall,[0,10.42,0],[.8,.24,60],cream);
    for(let i=-3;i<=3;i++){
      add(wall,[.44,5,i*8],[.43,9,.7],steel,true);
      add(wall,[.46,9.18,i*8],[.45,.25,.72],amber);
    }
    items.push(wall);
    const shade=colliderBox("marina-shelter-"+side,"quay-shelter",[shore-10,quay,mid+side*23],[7,4,14],steel);
    shade.name="Promenade · shade pavilion";
    shade.parts=[];
    for(const edge of [-1,1]){
      for(const offset of [-6,0,6])add(shade,[edge*2.9,1.7,offset],[.19,3.4,.19],steel,true);
      add(shade,[edge*1.75,3.75,0],[3.5,.22,14],side>0?teal:"#b5553f",true,-edge*.7);
      add(shade,[edge*3.47,3.36,0],[.14,.18,14],cream);
      add(shade,[-1.8,.26,edge*3],[.7,.52,4],timber,true);
    }
    items.push(shade);
    for(const step of [7,34,56]){
      const p=pieceById("harbor-lamp")!;
      items.push({id:"marina-lamp-"+side+"-"+step,piece:p.id,name:"Promenade · light",position:[shore-2,quay,mid+side*step],
        size:[...p.size],yaw:-90,solid:p.solid!==false,locked:false,color:p.color,parts:structuredClone(p.parts)});
    }
  }
}

/** The west bank of the outer basin is outside the active berth and shipping lane. */
export function crossingMarina():LayoutObject[] {
  const items:LayoutObject[]=[];
  quayside(items);
  gangway(items);
  docks(items);
  return items;
}
