import west from "../../../../avenlab-server/src/world/palmWest.json" with {type:"json"};
import rainbow from "../../../../avenlab-server/src/world/palmRainbow.json" with {type:"json"};
import { strandTaper } from "../../world/strandAlignment.ts";
import { palmThrough } from "./streetSection.ts";
import strand from "./strandTrace.json" with {type:"json"};

type Point=[number,number,number];
const mix=(a:number,b:number,t:number)=>a+(b-a)*t;
function ease(z:number,from:number,to:number) {
  const t=Math.max(0,Math.min(1,(z-from)/(to-from)));
  return t*t*(3-2*t);
}

// Space guide points by distance before smoothing the changes in survey
// heading. Keep both end points fixed and smooth each lane independently.
function steering(path:Point[]) {
  const distance=[0];
  for(let i=1;i<path.length;i++) {
    const [x,,z]=path[i], [u,,v]=path[i-1];
    distance.push(distance[i-1]+Math.hypot(x-u,z-v));
  }
  const length=distance.at(-1)!, count=Math.ceil(length/2);
  let j=1;
  const samples=Array.from({length:count+1},(_,i):Point=>{
    if(i===count)return path.at(-1)!;
    const s=i*length/count;
    while(distance[j]<s)j++;
    const t=(s-distance[j-1])/(distance[j]-distance[j-1]);
    return path[j-1].map((v,k)=>mix(v,path[j][k],t)) as Point;
  });
  return samples.map((p,i):Point=>{
    const r=Math.min(5,i,count-i);
    return p.map((v,k)=>{
      let sum=v;
      for(let n=1;n<=r;n++)sum+=samples[i-n][k]+samples[i+n][k];
      return sum/(2*r+1);
    }) as Point;
  });
}

// Native metres. The highway trace supplies the plan reference. The road
// flattens beyond Rainbow, with grade pins given as [z, outer lane height].
const grade=[
  [13700,1.34],[13735,1.30],[13800,1.55],[13950,2.25],
  [14070,2.5],[14150,2.95],[14200,3.25],[14285,3.75],
];
function atZ(rows:number[][],z:number,axis:0|1) {
  const i=rows.findIndex((row,index)=>index>0 && row[axis]>=z), a=rows[i-1], b=rows[i];
  return mix(a[1-axis],b[1-axis],(z-a[axis])/(b[axis]-a[axis]));
}

// Westbound Palm at 9th to the northbound Strand. Lane 0 is the curb
// through lane. Both left-turn lanes at Delaware stay on the beach branch.
export function strandEntry(lane:0|1):Point[] {
  const ninth=west.junctions.find(j=>j.name==="9th")!;
  const path=west.sections.filter(row=>row[0]<=ninth.x).reverse().map((row):Point=>{
    const [x,y,c,,,,,fall]=row, {outer,through,split}=palmThrough(row);
    const z=(through+(lane===0?outer:split))/2;
    return [x,y-Math.abs(z-c)*fall,z];
  });
  const [,y0,z0]=path.at(-1)!, [,lip,north]=rainbow.edge[0];
  const width=3.35, inset=1.8+width*(lane+.5);
  for(const [x,y,z,dx,dz] of rainbow.edge.slice(1)) {
    const t=strandTaper(x), d=mix(z0-north,inset,t);
    path.push([x-d*dx,y+mix(y0-lip,.015*inset,t),z-d*dz]);
  }

  // Hold the east deck through the two divided sections. The carriageway
  // rejoins the tangent at 13700, where the long Strand guide takes over.
  const [x1,,z1]=path.at(-1)!, start=x1-atZ(strand,z1,1);
  for(let z=14280;z>=13700;z-=2) {
    const shift=3.6*ease(z,14130,13990)*ease(z,13705,13739);
    const offset=mix(start,5-width*lane,ease(z,z1,14130))+shift;
    path.push([atZ(strand,z,1)+offset,atZ(grade,z,0)+.05*lane,z]);
  }
  return steering(path);
}
