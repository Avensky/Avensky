import { crossingLaneAt, caysCrossings } from "./caysCrossings.ts";
import { strandEntry } from "./strandEntry.ts";
import shared from "./strandTrace.json" with {type:"json"};
import north from "./strandNorth.json" with {type:"json"};

type Point=[number,number,number];
type Section={name:string; guide:Point[]; startM:number; lengthM:number};

// Outside the surveyed Cays, use the shared highway reference and eastern TIGER
// carriageway at the splits. X offsets are steering hints in native metres,
// never additional pavement, new collision, or a change of elevation datum.
const silverStrand=[
  [11820,-9],[11875,-7],[11960,-6.5],[12040,-7.5],[12130,-9],[12210,-9],
  [12280,-3.5],[12325,-2],[12395,-2],[12455,-3.7],[12498,-1.7],
  [12570,-2],[12612,-3.8],[12620,-4.8],[12660,-8.1],[12710,-7.45],
];
const orange=[
  [4030.68,0],[4040,-3.2],[4060,-2],[4090,-7.2],[4096,-7.5],[4120,-3.9],
  [4150,-4],[4190,-3.8],[4240,-2.1],[4270,-1.9],[4290,-4.25],[4325,-5.5],
  [4335,-5.9],[4345,-5.1],[4360,-4.8],[4390,-3.9],[4410,-3],[4430,-2],
  [4445,-2.1],[4460,-2.7],[4468,-2.65],[4475,-3.6],[4490,-4.3],[4505,-4.4],
  [4515,-3.6],[4530,-2.3],[4540,-1.7],[4560,-1.7],[4590,-1.8],[4620,-1.7],
  [4635,-2.35],[4645,-1.7],[4655,.9],[4665,-2],[4670,-3.5],[4700,-5],
  [4800,-4],[4850,-2],[4880,-1.2],[4910,-.2],[4940,-.3],[4970,-1.2],
  [5000,-2.7],[5030,-3.4],[5060,-4.2],[5090,-4.85],[5110,-4.43],[5115,-4.38],
  [5130,-3.45],[5145,-3.1],[5190,-6],[5260,-6.7],[5400,-8],[5530,-7],[5600,-9],
];
// Keep the inside through lane on the shared deck. Allow room for the
// reaction and braking window at the two narrow approaches.
const inside=[
  [10650,1.9],[11200,1.9],[11280,1.1],[11475,1.1],[11590,1.9],
  [13050,1.9],[13140,1.1],[13280,1],[13350,1.5],[13640,1.9],[13680,1.65],
];
// Estimated road height for the deck picker only. The native test requires
// real, upward-facing pavement and all four tires at every probe.
const grade=[
  [4030,1.15],[4100,1.5],[4300,1.7],[4500,1.65],[4700,1.9],[4900,1.65],
  [5100,1.48],[5200,1.65],[5400,1.4],[5700,1.47],[5900,1.3],[6100,.85],
  [6400,1.15],[6700,.88],[6900,1.23],[7100,1.7],[7300,2.74],[7400,2.77],
  [7500,2.14],[7700,2.23],[7900,2.29],[8000,2],[8100,1.42],[8300,1.03],
  [8700,1.49],[8800,1.69],[8900,2.17],[9100,3.36],[9300,3.71],[9500,3.59],
  [9700,3.13],[9800,2.85],[9900,3.14],[10100,3.11],[10300,2.68],[10400,2.4],
  [10500,1.8],[10900,1.52],[11300,1.28],[11500,1.54],[11700,1.58],
  [11900,2.18],[12000,2.55],[12100,2.32],[12200,2.53],[12300,1.66],
  [12500,1.69],[12700,2.18],[12900,2.53],[13000,2.42],[13100,1.85],
  [13300,2.34],[13500,1.91],[13700,1.39],
];

function sample(points:number[][],z:number) {
  let l=0,r=points.length-1;
  while(r-l>1) {
    const m=(l+r)>>1;
    if(points[m][0]<=z)l=m;else r=m;
  }
  const [a,x]=points[l],[b,y]=points[r];
  return x+(y-x)*Math.max(0,Math.min(1,(z-a)/(b-a)));
}

const center=shared.map(([x,z])=>[z,x]);
const east=north.map(([x,z])=>[z,x]).reverse();
function through(z:number) {
  for(const series of [orange,silverStrand]) {
    if(z>=series[0][0] && z<=series.at(-1)![0])return sample(east,z)+sample(series,z);
  }
  const slope=(sample(center,z+10)-sample(center,z-10))/20;
  return sample(center,z)+sample(inside,z)*Math.hypot(1,slope);
}

// Round survey corners in metre space before taking steering samples.
// Keep the first and last tie points exact.
function northGuide(start:Point) {
  const end=east[0][0], top=start[2], last=top-Math.ceil(end);
  let line=Array.from({length:last+1},(_,i)=>through(top-i));
  for(let pass=0;pass<3;pass++) {
    line=line.map((x,i)=>{
      const radius=Math.min(6,i,last-i);
      for(let j=1;j<=radius;j++)x+=line[i-j]+line[i+j];
      return x/(radius*2+1);
    });
  }
  const guide=[start];
  // Use the installed median-side lane all the way through the Cays.
  // Match the adjoining steering hints over 36 m outside each end.
  const rows=caysCrossings.rows;
  for(let i=4;i<last;i+=4) {
    const z=top-i, measured=crossingLaneAt(z,"inner");
    if(measured) {
      guide.push(measured);
      continue;
    }
    const endZ=z>rows[0][0] ? rows[0][0] : rows.at(-1)![0];
    const gap=Math.abs(z-endZ);
    let x=line[i], y=sample(grade,z);
    if(gap<36) {
      const [tipX,tipY]=crossingLaneAt(endZ,"inner")!;
      const t=gap/36, weight=1-t*t*(3-2*t);
      x+=weight*(tipX-line[top-endZ]);
      y+=weight*(tipY-sample(grade,endZ));
    }
    guide.push([x,y,z]);
  }
  guide.push([east[0][1],sample(grade,end),end]);
  return guide;
}

export function buildStrandCorridor() {
  const sections:Section[]=[];
  let lengthM=0;
  function add(name:string,guide:Point[]) {
    const startM=lengthM;
    for(let i=1;i<guide.length;i++) {
      lengthM+=Math.hypot(guide[i][0]-guide[i-1][0],guide[i][2]-guide[i-1][2]);
    }
    sections.push({name,guide,startM,lengthM:lengthM-startM});
  }
  const entry=strandEntry(1);
  add("9th Street • Palm fork and Rainbow",entry);
  const strand=northGuide(entry.at(-1)!);
  let index=0;
  function to(name:string,z:number) {
    const first=index;
    while(index+1<strand.length && strand[index][2]>z)index++;
    add(name,strand.slice(first,index+1));
  }
  to("Silver Strand Boulevard",10652);
  to("Coronado Cays",9600);
  to("Silver Strand • Coronado approach",5600);
  to("Orange Avenue",east[0][0]);
  return {approach:"northbound" as const,sections,lengthM};
}
