// Compressed Silver Strand in the same metre frame as the installed bridge
// and Palm Avenue. Each station is [south, east, dx/dz]. The cross-bay
// datum is halfway across the river mouth. The optional fourth value
// counts intervals on the incoming curve. Keep equal freeway spacing
// there without copying the eastward bend of I-805 onto the shoreline.
export const strandDatum = {z:900,i5:316,i805:811};
const line=[
  [439.573,-185,-.20],[492,-202,-.32],[566,-220,-.13],
  [627,-224,0],[695,-220,.09],[808,-200,.22],
  [900,2*strandDatum.i5-strandDatum.i805,.21],[1036,-154,.17],
  [1199,-131,.115],[1335,-116,.14],[1382,-107,.29],
  // Give the turn south of the Cays a distinct entry, apex and runout.
  // The paved route and the offset bikeway use the same tangent here.
  [1415,-92.7,.54],[1450.8,-78.54,.08],[1473.135,-76.454,.16,1],
  [1489.966,-70.851,.54,2],[1501.293,-61.73,1.07,2],[1514.96,-44.39,1.27],
  [1528.627,-27.051,1.14],[1565,7,1.01,1],[1640,96,1.37,2],[1720,223,1.7],
  [1780,323,1.43],[1810,359,1.01],[1830,378.153,.94],
];
export function strandX(z){
  const i=line.findIndex(q=>q[0]>z);
  if(i<=0){const [v,x,k]=i===0?line[0]:line.at(-1);return x+k*(z-v)}
  const [a,x,r]=line[i-1],[b,y,s]=line[i],t=(z-a)/(b-a);
  return x+(y-x)*t*t*(3-2*t)+(b-a)*t*(1-t)*((1-t)*r-t*s);
}
export const roadStations=line.slice(1).flatMap(([z,,,intervals],i)=>{
  // Spend more samples on the tightest part of the turn than the long
  // tangent to the south. Retain the existing streaming boundaries.
  const a=line[i][0];
  const n=intervals??Math.ceil((z-a)/21);
  return Array.from({length:n},(_,j)=>a+(z-a)*j/n);
}).concat(line.at(-1)[0]);
// The trail follows the bayward shoulder, leaving a planted verge.
// Surface elevation is flush at the two tunnel drives and Cays crossing.
export function strandTrack(){
  const interior=roadStations.filter(z=>z>=460 && z<=1810).map(z=>{
    const slope=(strandX(z+.1)-strandX(z-.1))*5,h=Math.hypot(slope,1);
    const d=14.5+1.3*Math.sin(z*.014);
    const x=strandX(z)+d/h,v=z-d*slope/h;
    const y=Math.abs(v-518)<24||Math.abs(v-612)<27?1.2:Math.abs(v-1199)<25?1.145:1.09;
    return [x,y,v,1/h,-slope/h];
  });
  // Finish at the village shoulder and the north edge of Palm Avenue.
  return [[-179.6,1.97,442.4,.96,.28],[-176.9,1.56,453,1,0],[-178,1.2,466,.98,.2],
    ...interior,[382,1.19,1811,.68,-.7332],[390,1.39,1824.55,.98,-.199]];
}
export const slips=[1240,1335,1430];
export const strandClub={x:-98,z:681};
