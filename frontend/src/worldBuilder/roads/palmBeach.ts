import { samplePalm } from "../../world/palmAvenue.ts";
import { palmWalkWidth } from "./palmWalks.ts";

type Point = number[];
type Mesh = Point[][];
const round = (v:number) => Math.round(v * 10000) / 10000;
const seventh = 4177.635, farLip = seventh + 12;

// Old Palm, from Seacoast back to the one-way mouth of the beach turn.
// X, estimated road grade, centre Z, pavement width in world metres.
// Fit the regional coast relief between the IB stop pairs. Rainbow joins
// from the north. Only 7th continues through the southern walk here.
const profile = [
  [2925,2,14649,11.1], [3025,3.08,14647,11.1], [3125,4.23,14645,11.1],
  [3200,5.08,14644,11.1], [3338,5.5,14642,11.1], [3450,5.78,14643,17.9],
  [3600,6.14,14644,17.9], [3750,6.5,14645,17.9], [3827,6.6,14646,17.9],
  [3968,6.65,14649,17.9], [4100,6.66,14648,17.9], [4135,6.56,14647.5,17.9],
  [4160,6.27,14647.5,17.9], [seventh,6.075,14648,17.9],
  [farLip,6.045,14649,6.6], [4199,6.04,14649,6.6],
];

// Fit the slanted southern edge of the signed 7th Street stub at metre
// intervals. A 4 mm overlap keeps its rounded float coordinates sealed.
function junction(x:number) {
  const k = x - seventh;
  return [x,round(5.6448 + .007*k + .0005*Math.max(0,k-9)**2),
    round(14626.4076 + .47268*k - .0014*k*k)];
}

// Project the 7th connector onto the same skew ramp as the street mesh.
export function seventhRamp(x:number,z:number) {
  const [,y,center,width]=samplePalm(profile,x);
  const [,h,tip]=junction(x);
  if(z<tip) return null;
  return [x,h+(y-h)*Math.min(1,(z-tip)/(center-width/2-tip)),z];
}

export function buildPalmBeach() {
  // Each row carries X, road Y, north edge, south edge and outer sidewalk Z.
  const beach:Point[] = [], street:Mesh = [], deck:Mesh = [], soil:Mesh = [];
  for (let i=0; i<profile.length; i++) {
    const start = profile[Math.max(0,i-1)][0], end = profile[i][0];
    const count = Math.max(1,Math.ceil((end-start)/(start===seventh ? 1 : 12)));
    for (let j=1; j<=count; j++) {
      const x = round(start+(end-start)*j/count);
      const [,y,z,width] = samplePalm(profile,x);
      beach.push([x,y,z-width/2,z+width/2,z+width/2+palmWalkWidth].map(round));
    }
  }

  for(const x of [3929.15,3939.45,seventh-2.15,farLip+2.15]) {
    const i=beach.findIndex(r=>r[0]>=x);
    if(beach[i][0]!==x) beach.splice(i,0,samplePalm(beach,x).map(round));
  }
  // Always sweep west to east, with each section ordered north to south.
  function strip(mesh:Mesh, a:Point, b:Point, c:Point, d:Point) {
    mesh.push([a,b,d], [a,d,c]);
  }
  function section([x,y,n,s,w]:Point) {
    const rise=x>=seventh && x<=farLip?0:.13;
    return {
      north:[x,y,n], south:[x,y,s],
      curb:[x,round(y+rise),s], walk:[x,round(y+rise),w],
      bedN:[x,round(y-.62),n], bedS:[x,round(y-.62),w],
      bankN:[x,round(y-.4),round(n-8)], bankS:[x,round(y-.4),round(w+8)],
    };
  }
  const rows = beach.map(section);
  const lower = ([x,y,z]:Point, drop:number) => [x,round(y-drop),z];
  for (let i=1; i<rows.length; i++) {
    const a = rows[i-1], b = rows[i];
    strip(street,a.north,a.south,b.north,b.south);
    if(a.curb[0]<seventh || b.curb[0]>farLip)
      strip(deck,a.curb,a.walk,b.curb,b.walk);
    strip(soil,a.bedN,a.bedS,b.bedN,b.bedS);
    strip(soil,lower(a.walk,.24),a.bankS,lower(b.walk,.24),b.bankS);
    if (a.north[0]>=seventh && b.north[0]<=farLip) {
      const left = junction(a.north[0]), right = junction(b.north[0]);
      strip(street,left,a.north,right,b.north);
      strip(soil,lower(left,.62),a.bedN,lower(right,.62),b.bedN);
    } else {
      strip(soil,a.bankN,lower(a.north,.11),b.bankN,lower(b.north,.11));
    }
  }
  // Feather the last cross-section down to the sand beyond Seacoast.
  const end = rows[0];
  const toe = ([x,y,z]:Point) => [x-8,round(y-.48),z];
  strip(soil,toe(end.north),toe(end.walk),lower(end.north,.11),lower(end.walk,.24));
  return {street,deck,soil,beach};
}
