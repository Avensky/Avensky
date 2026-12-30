import { gradeStreet } from "./palmStreets.ts";
import { streetStandards } from "./streetSection.ts";

type Rail = { x:number; y:number; z:number; platform:number[] };
type Approach = { x:number; half:number; north:number };
type P = number[];
type Faces = P[][];
type Surface = {
  deck:Faces; soil:Faces; walks:Faces; bank:P[]; cut:P[];
  quad:(target:Faces,a:P,b:P,c:P,d:P)=>void;
};

type Bank = {west:number; east:number; first:number; count:number; aisles:number[]};
type Slot = {x:number;y:number;z:number;yaw:number};

// The same ordered spaces drive the instanced vehicles and fixed bodies.
// Select gaps per row, leaving more choices in the distant north rows.
function populate(banks:Bank[],y:number,pitch:number,offset:number) {
  const cars:Slot[]=[],vacant:Slot[]=[];
  let seed=662042;
  function random() {
    seed=(Math.imul(seed,1664525)+1013904223)>>>0;
    return seed/4294967296;
  }
  for(const [side,{first,count,aisles}] of banks.entries()) {
    for(const [row,v] of aisles.entries()) for(const d of [-1,1]) {
      // Leave the inside corner of the BRZ's turn into the closest aisle open.
      const corner=side===0 && row===aisles.length-1 && d===1;
      const gaps=new Set<number>();
      if(corner) gaps.add(count-1);
      const available=side===0 ? (row===0 && d===-1?0:1) : [3,2,2,1][row];
      while(gaps.size<Math.min(count,available)) gaps.add(Math.floor(random()*count));
      for(let i=0;i<count;i++) {
        const open=gaps.has(i);
        const x=first+(i+.5)*pitch, z=v+d*offset;
        const yaw=(random()<.31?-d:d)>0?0:Math.PI;
        (open?vacant:cars).push({x:x+(open?0:(random()-.5)*.19),y,
          z:z+(open?0:(random()-.5)*.23),yaw});
      }
    }
  }
  return {cars,vacant};
}

export function stationParking(rail:Rail, street:Approach) {
  const {x,half,north}=street, {y,z,platform}=rail;
  const {walk,rise}=streetStandards;
  const curb=x-half, west=platform[1]+1.5, east=curb-walk;
  const aisles=[z-76,z-54], aisleHalf=4.5, depth=5.5, pitch=2.85;
  const first=west+7.6, count=Math.floor((east-first-.75)/pitch);
  const near={west,east,aisles,first,count};
  // Preserve the forecourt and the turn off Palm. Mirror the return lane
  // on the far edge of the larger lot behind the frontage.
  const start=x+half+walk;
  const extension={west:start,east:start+1.5+20*pitch+7.6,
    first:start+1.5,count:20,aisles:[z-142,z-120,z-98,z-76]};
  const margin=aisleHalf+depth+.3;
  if(count<2 || north<z-extension.aisles[0]+margin+3) throw Error("Station access lacks space for parking");
  const spaces=populate([near,extension],y,pitch,aisleHalf+depth/2);
  const plaza={north:aisles[1]+margin,south:z-20,level:y+rise};
  const lot={...near,extension,plaza,aisleHalf,depth,pitch,...spaces};

  // One set of street samples even when both banks share a driveway.
  const centers=[...new Set([...aisles,...extension.aisles])].sort((a,b)=>a-b);
  const lips=(v:number)=>[v-aisleHalf,v+aisleHalf];
  const rows=gradeStreet([z-north,...centers.flatMap(lips),z-24,z-12].map(v=>[v,x,y,half,0]));
  const openings=centers.map(v=>[v,aisleHalf,+aisles.includes(v),+extension.aisles.includes(v),0]);
  const access={rows,openings};
  function install({deck,soil,walks,bank,cut,quad}:Surface) {
    const panel=(target:Faces,l:number,r:number,a:number,b:number,h:number,k=h)=>
      quad(target,[l,h,a],[r,h,a],[r,k,b],[l,k,b]);
    const edge=z-12-walk;
    for(const row of [near,extension]) {
      const pad=[row.aisles[0]-margin,...row.aisles.flatMap(lips),row.aisles.at(-1)!+margin];
      const [l,r]=row===near?[east,curb]:[x+half,start];
      for(let i=1;i<pad.length;i++) {
        panel(deck,row.west,row.east,pad[i-1],pad[i],y);
        if(i%2===0) panel(deck,l,r,pad[i-1],pad[i],y);
      }
    }
    const top=aisles[0]-margin;
    const link=[[top,rise],...aisles.flatMap(v=>[[v-4,rise],[v-1,0],[v+1,0],[v+4,rise]]),
      [plaza.north,rise],[plaza.south,rise],[edge-3,rise],[edge,0]];
    for(let i=1;i<link.length;i++) {
      const [a,h]=link[i-1], [b,k]=link[i];
      panel(walks,platform[1],west,a,b,y+h,y+k);
    }
    // The existing sidewalk has already reached full rise behind the bus
    // shelter here. Stop short of the curved street return at the east.
    panel(walks,west,east,plaza.north,plaza.south,plaza.level);
    panel(walks,rail.x+22,rail.x+26,plaza.south,edge,plaza.level);
    // Tie both pads into the 8 m access verge without overlaying it.
    panel(soil,rail.x+10,curb-8,top-2,z-20,y-.38);
    bank.push([platform[1]-10,curb+10,top-12,edge+10,y-.7]);
    cut.push([platform[1],curb,top-2,edge]);
    const a=extension.aisles[0]-margin-2,b=extension.aisles.at(-1)!+margin+2;
    panel(soil,x+half+8,extension.east+2,a,b,y-.38);
    bank.push([x+half-10,extension.east+12,a-10,b+10,y-.7]);
    cut.push([x+half,extension.east+2,a,b]);
  }
  return {access,install,lot};
}
