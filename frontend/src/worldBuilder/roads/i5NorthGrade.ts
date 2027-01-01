import measured from "./i5NorthNavd88.json" with {type:"json"};
import { ease } from "./exitApproach.ts";

// USGS D24 ground controls, metres NAVD88. See scripts/gis/i5-north-grade.py.
// Z increases south. Interpolate the obscured stretch below the Coronado
// deck from the exposed shoulders of the vertical curve at 15460 and 15490.
const first = measured[0][0], last = measured.at(-1)![0];
function slope(i:number) {
  const [z,y]=measured[i], [next,h]=measured[i+1];
  return (h-y)/(next-z);
}
const tangents = measured.map((_,i)=>{
  if (i===0) return slope(0);
  if (i===measured.length-1) return slope(i-1);
  const a=slope(i-1), b=slope(i);
  return a*b<=0 ? 0 : 2*a*b/(a+b);
});

export function i5NorthNavd88(z:number) {
  if(!Number.isFinite(z) || z<first || z>last) throw RangeError("Outside I-5 North ground controls");
  const i=Math.max(1,measured.findIndex(row=>row[0]>=z));
  const [a,low]=measured[i-1],[b,high]=measured[i];
  const t=(z-a)/(b-a),s=1-t;
  return low+(high-low)*t*t*(1+2*s)+(b-a)*s*t*(s*tangents[i-1]-t*tangents[i]);
}

// Use the local IB road datum. Ease into the existing northbound floor
// below Palm at Z 14609 without regrading the earlier Main Street merge.
// Only the game surface extends the endpoint heights beyond the survey.
export function i5NorthGrade(z:number) {
  const station=Math.max(first,Math.min(last,z));
  const target=i5NorthNavd88(station)-.765;
  const blend=ease(first,14796,station);
  return 2.28+(target-2.28)*blend;
}
