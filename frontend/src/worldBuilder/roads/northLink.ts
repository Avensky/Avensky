import {ease} from "./exitApproach.ts";

// Palm uses east-west rows, Coronado measures offsets normal to I-5.
type Point=number[];
type Row=(d:number,lift?:number)=>Point;
function cubic(a:number,b:number,da:number,db:number,length:number,position:number) {
  const t=position/length,s=1-t;
  const value=a+(b-a)*t*t*(3-2*t)+length*t*s*(da*s-db*t);
  const slope=6*t*s*(b-a)/length+da*s*(1-3*t)+db*t*(3*t-2);
  return [value,slope];
}
export function northLink(palm:Point[],seat:Row,tangent:number,
  makeRow:(x:number,y:number,z:number,dx:number,dz:number)=>Row) {
  const [pz,px,py]=palm.at(-1)!,[az,ax,ay]=palm.at(-2)!;
  const [cx,cy,cz]=seat(0);
  const length=cz-pz,dx=(px-ax)/(pz-az),dy=(py-ay)/(pz-az);
  // A single cubic would intrude into southbound pavement above the
  // Exit 4 gore. Clear its bank before turning toward Palm.
  const bend=15140,bx=7247.5,gradient=.995;
  function section(z:number) {
    if(z===cz)return seat;
    const [x,m]=z<=bend
      ? cubic(px,bx,dx,gradient,bend-pz,z-pz)
      : cubic(bx,cx,gradient,tangent,cz-bend,z-bend);
    const [y]=cubic(py,cy,dy,0,length,z-pz);
    // Hold the projected lane width as the cross sections turn. Palm's
    // skew rows start at 3.47 m across the track and finish at 3.65 m.
    const progress=ease(pz,pz+52,z),heading=Math.atan(m);
    const theta=heading*progress;
    const width=1/Math.hypot(1,dx);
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
