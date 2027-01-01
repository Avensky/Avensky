import {i5NorthX} from "./i5NorthAlignment.ts";
import {i5NorthGrade} from "./i5NorthGrade.ts";
import {ease} from "./exitApproach.ts";

// Palm uses east-west rows, Coronado measures offsets normal to I-5.
type Point=number[];
type Row=(d:number,lift?:number)=>Point;
export function northLink(palm:Point[],seat:Row,
  makeRow:(x:number,y:number,z:number,dx:number,dz:number)=>Row) {
  const [pz,px]=palm.at(-1)!;
  const [,,cz]=seat(0);
  function section(z:number) {
    if(Math.abs(cz-z)<.0001)return seat;
    const lo=Math.max(pz,z-.5),hi=Math.min(cz,z+.5);
    const m=(i5NorthX(hi)-i5NorthX(lo))/(hi-lo);
    const x=z===pz?px:i5NorthX(z),y=i5NorthGrade(z);
    // Hold the projected lane width as the cross sections turn. Palm's
    // skew rows meet the standard 3.65 m section over the first 52 m.
    const progress=ease(pz,pz+52,z),heading=Math.atan(m);
    const theta=heading*progress;
    const width=1/Math.hypot(1,m);
    const scale=(width+(1-width)*progress)/Math.cos(heading-theta);
    return makeRow(x,y,z,Math.cos(theta)*scale,-Math.sin(theta)*scale);
  }
  // Space dashes by arc length and carry the phase through Palm.
  const distances=[0];
  let prev=px;
  for(let z=pz+1;z<=cz;z++) {
    const x=section(z)(0)[0];
    distances.push(distances.at(-1)!+Math.hypot(x-prev,1));
    prev=x;
  }
  const total=distances.at(-1)!,count=Math.round(total/10);
  const points:{ring:Row;dash:boolean}[]=[];
  let i=0;
  for(let period=0;period<count;period++)for(const offset of [0,3,6.5]) {
    const station=(period+offset/10)*total/count;
    while(distances[i+1]<station)i++;
    points.push({ring:section(pz+i+(station-distances[i])/(distances[i+1]-distances[i])),dash:offset===0});
  }
  points.push({ring:seat,dash:false});
  return points;
}
