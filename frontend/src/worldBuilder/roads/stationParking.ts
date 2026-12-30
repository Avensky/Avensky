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

// Two open aisles on the station side of the access road. The first turn
// from Palm retains the normal curved returns. Dimensions beyond that turn
// are a gameplay fit. Reserve a full driving lane behind the parking rows.
export function stationParking(rail:Rail, street:Approach) {
  const {x,half,north}=street, {y,z,platform}=rail;
  const {walk,rise}=streetStandards;
  const curb=x-half, west=platform[1]+1.5, east=curb-walk;
  const aisles=[z-76,z-54], aisleHalf=4.5, depth=5.5, pitch=2.85;
  const top=aisles[0]-aisleHalf-depth-.3, bottom=aisles[1]+aisleHalf+depth+.3;
  const first=west+7.6, count=Math.floor((east-first-.75)/pitch);
  if(count<2 || north<z-top+3) throw Error("Station access lacks space for parking");
  const lot={west,east,aisles,aisleHalf,depth,pitch,first,count};
  // Pin both edges of each opening to the side-street samples so its
  // sidewalk ends at the asphalt and ramps to zero rise at each lip.
  const lips=aisles.flatMap(v=>[v-aisleHalf,v+aisleHalf]);
  const rows=gradeStreet([z-north,...lips,z-24,z-12].map(v=>[v,x,y,half,0]));
  const access={rows,openings:aisles.map(v=>[v,aisleHalf,1,0,0])};
  function install({deck,soil,walks,bank,cut,quad}:Surface) {
    const panel=(target:Faces,l:number,r:number,a:number,b:number,h:number,k=h)=>
      quad(target,[l,h,a],[r,h,a],[r,k,b],[l,k,b]);
    const edge=z-12-walk;
    const pad=[top,...lips,bottom];
    for(let i=1;i<pad.length;i++) {
      panel(deck,west,east,pad[i-1],pad[i],y);
      if(i%2===0) panel(deck,east,curb,pad[i-1],pad[i],y);
    }
    // Join the platform ramp at its low end. A second dropped section
    // beside the nearer aisle links the car park to this footway.
    const link=[[top,rise],[aisles[1]-4,rise],[aisles[1]-1,0],[aisles[1]+1,0],
      [aisles[1]+4,rise],[edge-3,rise],[edge,0]];
    for(let i=1;i<link.length;i++) {
      const [a,h]=link[i-1], [b,k]=link[i];
      panel(walks,platform[1],west,a,b,y+h,y+k);
    }
    // Tie into the existing 8 m access verge without overlaying it.
    panel(soil,rail.x+10,curb-8,top-2,z-20,y-.38);
    bank.push([platform[1]-10,curb+10,top-12,edge+10,y-.7]);
    cut.push([platform[1],curb,top-2,edge]);
  }
  return {access,install,lot};
}
