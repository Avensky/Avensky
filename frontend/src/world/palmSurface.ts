import { BufferAttribute, type BufferGeometry } from "three";
import plan from "../../../avenlab-server/src/world/palmCrossing.json" with { type: "json" };
import cycle from "../../../avenlab-server/src/world/palmCycle.json" with { type: "json" };
import junction from "../../../avenlab-server/src/world/palmNorth.json" with { type: "json" };
import { exit4Earth } from "./palmExit4Surface.ts";
import { crossingY } from "./palmCrossing.ts";
import { mainEarth, supersededMain } from "./palmMainSurface.ts";
import { supersededStation } from "./palmStationSurface.ts";
import { supersededWest } from "./palmWestSurface.ts";
import { samplePalm } from "./palmAvenue.ts";
import { elevation } from "./palmNorthGarden.ts";

// Match the native north_earth diagonal for the cut between the bike
// crossing and the south ramp. Build one triangle list per worker.
const approach:number[][][]=[];
for(let i=1;i<junction.grid.length;i++) {
  const a=junction.grid[i-1], b=junction.grid[i];
  for(let j=1;j<a.length;j++)
    approach.push([a[j-1],a[j],b[j]],[a[j-1],b[j],b[j-1]]);
}

// Match the native, cell-aligned replacement exactly. Layer 1 and the
// old narrow elevated road have separate bounds from the lower levels.
export function supersededPalm(x:number,y:number,z:number) {
  return supersededMain(x,y,z) || (x>=6935.63 && x<=7040 && z>=14644 && z<14698 && y>12) ||
    (x>=7040 && x<7118 && z>=14575.38 && z<14658 && (y>12 || (z<14646 && y>4))) ||
    (y<9 && x>=(z<14575.387?6970:6955.635) && x<=7068 && z>=14555.387 && z<14635.387) ||
    (x>=(z>=14200 ? 7045.635 : 7035.635) && x<=7115.635 && z>=14105.387 && z<14575.387) ||
    (x>=6515.635 && x<6935.635 && z>=(x<6915.635 ? 14635.387 : 14645.387) &&
    z<(x<6535.635 ? 14685.387 : 14705.387)) ||
    (x>=6985.63 && x<=7015.64 && z>=14655.38 && z<=14667.15 && y>=10 && y<=11.1);
}

// South of the Palm bridge the carriageways bend away from the old
// rectangular cut. Keep 3 m clear at each shoulder, then roll the ground
// back over 32 m. Sample each strip against the same original height so
// overlapping verges don't deepen the cut. Round off the ends in plan.
function freewayBank(x:number,y:number,z:number) {
  const run=32, start=14676;
  if(z<=start || z>=plan.north[plan.north.length-1][0]+run || x<7000 || x>7260)return y;
  const t=Math.min(1,(z-start)/run);
  const fade=t*t*(3-2*t);
  let floor=y;
  const cut=(station:number,west:number,east:number,height:number)=>{
    const d=Math.hypot(Math.max(0,west-x-3,x-east-3),z-station)/run;
    if(d<1)floor=Math.min(floor,y-Math.max(0,y-height+.40)*fade*(1-d*d*(3-2*d)));
  };
  for(const rows of [plan.south,plan.north]) {
    const [s,center,h]=samplePalm(rows,z);
    cut(s,center-8.95,center+8.95,h);
  }
  const [s,west,east,l,r]=samplePalm(junction.exit,z);
  cut(s,west,east,Math.min(l,r));
  return floor;
}

// Shared street scenes without the installed Coronado exit never opt in.
export function interchangeInfill(x:number,y:number,z:number) {
  if(x<6900 || x>8052 || z<14500 || z>16172)return y;
  if(x<=7260 && z<=15122)y=palmEarth(x,crossingY(x,y,z,false),z);
  return exit4Earth(x,y,z);
}

export function palmEarth(x:number,y:number,z:number) {
  y=freewayBank(x,y,z);
  y=mainEarth(x,y,z);
  // Recess the former slip through the last hill section.
  if(x>=6880 && x<=7001 && z>=14672 && z<=14710) {
    const h=elevation(approach,x,z);
    if(Number.isFinite(h)) y=Math.min(y,h-.35);
  }
  // Beyond the hill the bank ends at Z 14685 and the west abutment
  // ends at 14686. Keep the old sector below both gravel toes.
  const westSeat=Math.fround(7015.635);
  if((x>=7001 && x<=westSeat && z>=14685 && z<=14702) ||
     (x>=westSeat && x<=7047 && z>=14675 && z<=14686)) y=Math.min(y,1.7);
  // The old high bank can still emerge between the two independent
  // shoulder cuts. Recess it under the actual planted triangles up to
  // the Palm return, including the part south of the upper tile seam.
  if(z>=14440 && z<=14647.5 && x>=7082 && x<=samplePalm(junction.entry,z)[1]) {
    const bank=elevation(junction.banks,x,z);
    if(Number.isFinite(bank)) y=Math.min(y,bank-.35);
  }
  // Recess the old sector floor under the two fitted Palm abutments.
  if(z>=14646 && z<=14676 && ((x>=7016 && x<=7047) || (x>=7095 && x<=7128))) y=Math.min(y,1.9);
  // Sector positions and the native bank limits are single precision.
  if(z>=Math.fround(plan.north[0][0]) && z<=Math.fround(14575.387)) {
    const [,center,level]=samplePalm(plan.north,z);
    if(Math.abs(x-center)<=14) y=Math.min(y,level-.35);
    for(const rows of [junction.upper,junction.entry]) {
      if(z<rows[0][0] || z>rows[rows.length-1][0]) continue;
      const [,west,east,l,r]=samplePalm(rows,z);
      if(x<west-5 || x>east+5) continue;
      y=Math.min(y,l-.35,r-.35);
      if(rows===junction.upper && z>=14450) {
        const t=Math.min(1,(z-14450)/36);
        y=Math.min(y,l-.35-t*t*(3-2*t)*(l-2.35));
      }
    }
  }
  if(x>=6735 && x<=cycle.rejoin[1]) {
    const [,h,c]=samplePalm(cycle.route,x);
    if(Math.abs(z-c)<6) y=Math.min(y,h-.38);
  }
  if(x<6515.635 || x>7238 || z<14630 || z>14894 || (x>=6915.635 && z<14645.387)) return y;
  if(x<=6935.635) {
    const [,crest,,n,s]=samplePalm(plan.stations,x);
    if (z>=n-1.5 && z<=s+1.5) y=Math.min(y,crest-.38);
  }
  const verge=x<=plan.bankProfile[plan.bankProfile.length-1][0] ? plan.bankProfile : plan.bike;
  for(const rows of [verge,plan.flyover,plan.low,plan.lowJoin]) {
    if(x<Math.fround(rows[0][0]) || x>rows[rows.length-1][0]) continue;
    const [,road,center,half]=samplePalm(rows,x);
    const reach=rows===verge ? 1.5 : rows===plan.lowJoin ? 3.15 : half;
    if(Math.abs(z-center)<=reach+4) y=Math.min(y,road-.38);
    // The old ramp carried a high dirt embankment across the trail.
    // Follow the planted bank to the toe instead of clipping only a trench.
    if(rows===verge && x<=7015.635 && z>=center && z<=Math.min(14712,14701+.25*(x-6935.635))) {
      const fall=Math.max(0,Math.min(1,(z-center-reach)/(18-reach)));
      y=Math.min(y,road-.38-(road-1.88)*fall);
    }
  }
  return y;
}

// Both the game scene and the QA cameras receive decoded copies of the
// same signed sectors. Filter indexed road/paint faces before deformation.
export function clearPalmFaces(geometry:BufferGeometry, west=false, station=false) {
  const index=geometry.getIndex(), p=geometry.getAttribute("position");
  if(!index) return;
  const keep:number[]=[];
  for(let i=0;i<index.count;i+=3) {
    const a=index.getX(i),b=index.getX(i+1),c=index.getX(i+2);
    const x=(p.getX(a)+p.getX(b)+p.getX(c))/3;
    const y=(p.getY(a)+p.getY(b)+p.getY(c))/3;
    const z=(p.getZ(a)+p.getZ(b)+p.getZ(c))/3;
    if(!supersededPalm(x,y,z) && !(west && supersededWest(x,z)) && !(station && supersededStation(x,z))) keep.push(a,b,c);
  }
  if(keep.length!==index.count) geometry.setIndex(new BufferAttribute(new Uint32Array(keep),1));
}
