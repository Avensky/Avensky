import shared from "../worldBuilder/roads/strandTrace.json" with {type:"json"};
import north from "../worldBuilder/roads/strandNorth.json" with {type:"json"};
import { rainbowBend, rainbowHighwayStart } from "../worldBuilder/roads/strandJunctions.ts";
import { nearStrand, strandCrossing } from "./strandAlignment.ts";

// Survey distances keep the dash rhythm through curves and sector boundaries.
// Use the southern end of the completed highway markings at Rainbow's far
// taper. The urban junction and its turn lanes have their own paint.
const highwayStart=rainbowBend.at(rainbowHighwayStart,0);
function survey(line:number[][]) {
  let distance=0;
  return line.map(([x,z],i)=>{
    if(i)distance+=Math.hypot(x-line[i-1][0],z-line[i-1][1]);
    return {x,z,distance};
  });
}
const southbound=survey(shared),northbound=survey([...north].reverse());

function locate(line:typeof northbound,x:number,z:number) {
  let lo=0,hi=line.length-1;
  while(hi-lo>1) {
    const m=(lo+hi)>>1;
    if(line[m].z<=z)lo=m;else hi=m;
  }
  const a=line[lo],b=line[hi],slope=(b.x-a.x)/(b.z-a.z),scale=Math.hypot(1,slope);
  const center=a.x+(z-a.z)*slope;
  return {slope,offset:(x-center)/scale,distance:a.distance+(z-a.z)*scale,scale};
}
export function strandHighway(x:number,z:number) {
  if(z>highwayStart[2]+10 || z<northbound[0].z || !nearStrand(x,z,65) || strandCrossing(x,z)) return null;
  if(z>highwayStart[2]-10 && rainbowBend.station(x,z)<rainbowHighwayStart)return null;
  const south=locate(southbound,x,z),north=locate(northbound,x,z);
  const nearest=Math.abs(south.offset)<Math.abs(north.offset)?south:north;
  return Math.abs(nearest.offset)<=18?{south,north,nearest}:null;
}
