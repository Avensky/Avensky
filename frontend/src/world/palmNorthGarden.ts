import cycle from "../../../avenlab-server/src/world/palmCycle.json" with { type: "json" };
import crossing from "../../../avenlab-server/src/world/palmCrossing.json" with { type: "json" };
import plan from "../../../avenlab-server/src/world/palmNorth.json" with { type: "json" };
import { samplePalm } from "./palmAvenue.ts";
import { gardenBrush } from "./palmGarden.ts";

type P = [number, number, number];
const gravel=7, sand=10, clay=11, leaf=12, white=17, sage=19;
const tau = Math.PI*2;

// Sample the actual triangles. A bilinear interpolation of two changing
// slopes can put the roots well above a diagonal cut through a bank.
export function faceElevation([a,b,c]: number[][], x: number, z: number) {
  if (x<Math.min(a[0],b[0],c[0])-.001 || x>Math.max(a[0],b[0],c[0])+.001 ||
      z<Math.min(a[2],b[2],c[2])-.001 || z>Math.max(a[2],b[2],c[2])+.001) return;
  const u=b[0]-a[0], v=b[2]-a[2], s=c[0]-a[0], t=c[2]-a[2];
  const det=u*t-v*s;
  if (Math.abs(det)<1e-6) return;
  const i=((x-a[0])*t-(z-a[2])*s)/det, j=((z-a[2])*u-(x-a[0])*v)/det;
  if (i>=-.0001 && j>=-.0001 && i+j<=1.0001)
    return a[1]+i*(b[1]-a[1])+j*(c[1]-a[1]);
}

export function elevation(faces: number[][][], x: number, z: number) {
  let y = -Infinity;
  for (const face of faces) {
    const h=faceElevation(face,x,z);
    if(h!==undefined)y=Math.max(y,h);
  }
  return y;
}

export function palmNorthGarden() {
  const { tri,quad,random,mound,scrub,palm,tree,bush,agave,finish }=gardenBrush(51075, true);
  // Breaking up the hard silhouette with small sage tufts is cheaper than
  // planting an entire second layer of trees. Batch them with the canopies.
  function tuft([x,y,z]: P, size: number) {
    const angle=random()*tau;
    for(let i=0; i<5; ++i) {
      const a=angle+i*2.4, u=Math.cos(a)*size, v=Math.sin(a)*size;
      const tip: P=[x+u*.77,y+size*(.59+random()*.64),z+v*.77];
      tri(i%2 ? leaf : sage, [x+.18*v,y-.09,z-.18*u],tip,[x-.18*v,y-.09,z+.18*u]);
    }
  }

  // These rings use the same eased cross section, diagonal and two pier
  // stations as the native dirt. Keep both road shoulders outside the mound.
  const hill: P[][] = [];
  const ridge=plan.grid as P[][];
  const open=plan.hill.findIndex(row=>row[7]===undefined);
  for (let i=1; i<ridge.length; ++i) {
    const a=ridge[i-1], b=ridge[i];
    for (let j=0; j<10; ++j) {
      // Carry the soil to the crest on both sides of the trail. The
      // flowering shrubs below supply the color on the exposed bank.
      const hue=j===0 || j===9 ? gravel : sand;
      // The flat seat coincides with the structural soffit. Only one
      // surface should be visible there, even when viewed from below.
      if (i>=open || j<2 || j>=8) quad(hue,a[j],a[j+1],b[j+1],b[j]);
      hill.push([a[j],a[j+1],b[j+1]],[a[j],b[j+1],b[j]]);
    }
  }

  // Join the two gravel edges to the low ramp and the outside edge of
  // Palm. The returned bike lane takes over beyond the open span.
  const southToe: P[]=[];
  const slip = [...crossing.low.map(([x,y,z,w])=>[x,y,z-w]),
    ...crossing.lowJoin.slice(1).map(([x,y,z,dx,dz])=>[x-dx,y,z-dz])];
  for (const row of ridge) {
    const [x]=row[0];
    const [,v,r]=samplePalm(slip,x);
    southToe.push([x,v-.028,r-.016]);
  }
  for (let i=1; i<ridge.length; ++i) {
    const a=ridge[i-1], b=ridge[i];

    quad(gravel,a[10],southToe[i-1],southToe[i],b[10]);
  }

  const toeXs=[...new Set([...plan.hill,...crossing.bike].map(row=>row[0])
    .filter(x=>x<=ridge[ridge.length-1][0][0]))].sort((a,b)=>a-b);
  function tie(x: number): [P,P] {
    const [,y,crest,,edge,,,fall]=samplePalm(crossing.stations,x);
    const [,h,z]=samplePalm(crossing.bike,x);
    const [,n,ny]=samplePalm(plan.hill,x);
    const toe: P=x>=crossing.bike[0][0] ? [x,h-.064,z+1.64]
      : [x,y-Math.abs(edge-crest)*fall-.026,edge+.016];
    return [toe,[x,ny,n]];
  }
  for(let i=1; i<toeXs.length; ++i) {
    const [a,b]=tie(toeXs[i-1]), [c,d]=tie(toeXs[i]);
    quad(gravel,a,b,d,c);
  }

  function hillPoint(x: number, z: number): P {
    return [x,elevation(hill,x,z),z];
  }
  function awayFromPiers(x:number,z:number,radius:number) {
    return crossing.approachPiers.every(([u,v,r])=>Math.hypot(u-x,v-z)>1.32*r+.2+radius);
  }
  // The first bearing is the end of the solid fill, not the first pier.
  // Beyond it the curved span has a different grade and alignment.
  const bearing=plan.span[0][0];
  const soffit=(x:number)=>samplePalm(x<bearing?crossing.flyover:plan.span,x)[1]-1.2;
  for (let x=6874; x<6998; x+=1.76+random()*1.22) {
    const [,n,,c,,s]=samplePalm(plan.hill,x);
    for (let side=0; side<2; ++side) {
      const reach=Math.abs((side ? s : n)-c), t=.22+.68*random();
      // Keep the whole shrub clear of the box where the hill meets it.
      const d=x<plan.hill[open][0]+2 ? 7.2+(reach-8.7)*t : reach*t;
      const z=c+(side ? d : -d);
      const p=hillPoint(x,z);
      if (!Number.isFinite(p[1]) || !awayFromTrail(x,z,2.2) || !awayFromPiers(x,z,1.75)) continue;
      if (Math.abs(z-c)<7.4 && p[1]+1.95>soffit(x-1.75)) continue;
      if (Math.abs(z-c)>4.4 && random()<.24) bush(p,.62+random()*.88,random()<.36);
      else if (random()<.36) {
        scrub(p,.5+random()*.65,.43+.52*random());
      } else tuft(p,.32+random()*.55);
      const pebble=hillPoint(x+.24,z+.5);
      if (Number.isFinite(pebble[1])) mound(pebble,.15+random()*.3,.24,gravel,random()<.8?sand:clay);
    }
  }
  for (const [x,z,h] of [[6893,14676,5.7],[6904,14677,4.3],
    [6951,14701,4.7],[6971,14709,6.4],[6983,14696,5.2]]) {
    tree(hillPoint(x,z),h);
  }
  for (const [x,z,h] of [[6941,14677.1,8.3],[6947,14679.8,9.9],
    [6954,14682.6,7.1],[6961,14682.4,4.2],[6976,14700,8.8]]) {
    palm(hillPoint(x,z),h);
  }
  // The approach no longer has a wide strip between Palm and a parallel
  // cycle path. Seat that row on the exposed triangle bank north of the bend.
  for(const [x,d,h] of [[6957,4.5,7.7],[6962,5.5,10.5],[6969,3.8,8.8],[6975,4.7,6.9]]) {
    palm(hillPoint(x,samplePalm(plan.hill,x)[1]+d),h);
  }
  for(let x=6945;x<6979;x+=2.3+1.25*random()) {
    const z=samplePalm(plan.hill,x)[1];
    bush(hillPoint(x,z+2.32),.84+random()*.54,true);
    agave(hillPoint(x+.7,z+1.26),.48+random()*.52);
  }

  // Complete the cycle crossing from one cut edge to the other. The curb
  // returns fall with the exit, so the paint must also fall across the lane.
  const [start,end]=plan.opening;
  function dash(x: number, d: number): P {
    const z=14673.5+d;
    const [,w,e,a,b]=samplePalm(plan.exit,z);
    const y=x>=w && x<=e ? a+(b-a)*(x-w)/(e-w) : elevation(plan.fillets,x,z);
    return [x,y+.026,z];
  }
  for(let x=start+.16; x<end-.25; x+=2) {
    const b=Math.min(end-.11,x+1.25);
    const cuts=[x,...[plan.exit[0][1],plan.exit[0][2]].filter(k=>x<k && k<b),b];
    for (let i=1; i<cuts.length; ++i) {
      const a=cuts[i-1], c=cuts[i];
      for (const [l,r,color] of [[-1.49,-1.38,white],[-1.38,0,18],[0,1.38,18],[1.38,1.49,white]]) {
        quad(color,dash(a,l),dash(a,r),dash(c,r),dash(c,l));
      }
    }
  }

  // The same dirt triangles carry the shoulders and the vegetation. Draw
  // coarse gravel at the edge and warmer weathered soil farther up the cut.
  const banks=plan.banks;
  const roads=[plan.exit,plan.entry,plan.upper];
  function outside(x: number, z: number, clearance: number) {
    for (const rows of roads) {
      if (z<rows[0][0]-clearance || z>rows[rows.length-1][0]+clearance) continue;
      const [,w,e]=samplePalm(rows,z);
      if (x>w-clearance && x<e+clearance) return false;
    }
    return true;
  }
  for (const [a,b,c] of banks) {
    const x=(a[0]+b[0]+c[0])/3, z=(a[2]+b[2]+c[2])/3;
    const hue=outside(x,z,2.4) ? sand : gravel;
    tri(hue,[a[0],a[1],a[2]],[b[0],b[1],b[2]],[c[0],c[1],c[2]]);
  }

  // Close the exposed quarter metre between asphalt and gravel. Stay on
  // the exact outer edge and stop before the mouth, taper and shared merge.
  for (const [rows,lo,hi] of [[plan.exit,14686,14850],[plan.entry,14460,14633]] as const) {
    for (let i=1; i<rows.length; ++i) {
      const a=rows[i-1],b=rows[i];
      if (a[0]<lo || b[0]>hi) continue;
      for (const j of [1,2]) {
        const rim=(r: number[],drop: number): P=>[r[j],r[j+2]-drop,r[0]];
        quad(gravel,rim(a,.003),rim(b,.003),rim(b,.29),rim(a,.29));
      }
    }
  }

  // Observe the clear shoulder on both sides of every ramp and keep the
  // near corner free for the signal heads, crosswalks and driver sightlines.
  function room(x: number,z: number,r: number) {
    if (x<7060 && x+r>7037 && z>14550 && z<14700) return false;
    if (x+r>=7137 && x-r<=7184 && z+r>=14634 && z-r<=14685) return false;
    if (z+r>14645 && z-r<14677) return false;
    if (!outside(x,z,2.1+1.1*r)) return false;
    for (const road of [crossing.north,crossing.south]) {
      if (z<road[0][0]-r || z>road[road.length-1][0]+r) continue;
      const [,center]=samplePalm(road,z);
      if (Math.abs(x-center)<11+1.1*r) return false;
    }
    return true;
  }
  function ground(x: number, z: number, r: number, plant: (p: P)=>void) {
    if (!room(x,z,r)) return;
    const y=elevation(banks,x,z);
    if (Number.isFinite(y)) plant([x,y,z]);
  }
  function grove(x: number,z: number,h: number) {
    ground(x,z,3,p=>palm(p,h));
  }
  function oak(x: number,z: number,h: number) {
    ground(x,z,.54*h+.65,p=>tree(p,h));
  }

  // Palms grouped on the freeway side of the exit. Rosettes and flowering
  // ground cover sit lower on the slope at the approach to the signals.
  for (const [z,d,h] of [[14689,7.4,9.7],[14695,8.6,10.8],[14701,6,7.6],
    [14719,7.3,8.5],[14743,6.4,9.6],[14767,8,10.8],[14782,6.7,7.7],
    [14807,6.1,9.5],[14829,5.9,8.1]]) {
    grove(samplePalm(plan.exit,z)[1]-d,z,h);
  }
  for (let z=14687; z<14865; z+=4.8+4.2*random()) {
    const [,w,e]=samplePalm(plan.exit,z);
    ground(w-3.7-random()*1.55,z,1.13,p=>agave(p,.76+.36*random()));
    ground(w-7.2-random()*2,z,1.74,p=>bush(p,.8+.58*random(),random()<.42));
    ground(e+4.05+random()*1.25,z,1.65,p=>bush(p,.74+.62*random(),random()<.34));
    ground(e+7.7+random()*2.2,z,1.4,p=>scrub(p,1.4,.48+random()));
    ground(e+3.1,z+.78,.65,p=>tuft(p,.65));
  }
  for(let z=14689; z<14882; z+=11+random()*10) {
    const x=samplePalm(plan.exit,z)[2]+6.6+random()*3.4;
    oak(x,z,4.4+random()*2.8);
  }

  // A continuous canopy on the outer side of the two joining ramps
  // thins out before the final taper into the dry field.
  for (let z=14284; z<14634; z+=6.7+random()*4.7) {
    const x=samplePalm(z<plan.entry[0][0] ? plan.upper : plan.entry,z)[2];
    const dense=z<14402;
    if (dense || random()<.36) oak(x+7+1.45*random(),z,4.8+random()*2.7);
    ground(x+4.4,z,1.8,p=>bush(p,.89+.61*random(),random()<.25));
    if (dense) ground(x+9.5,z+2.8,1.85,p=>scrub(p,1.84,2.05));
    else ground(x+4.55,z+2.7,1.18,p=>agave(p,1.04));
  }

  // Two winding bands of pale aggregate on the bank beside the upper
  // ramp. Sample all four corners separately so the band follows the cut.
  function riprap(x: number,z: number,h: number,alongEntry=false) {
    const trace = (v: number, d: number): P => {
      const u=(alongEntry ? samplePalm(plan.entry,v)[1] : 0)+x+Math.sin(v*.18)*1.4+Math.cos(v*.36)*.52+d;
      return [u,elevation(banks,u,v)+.052,v];
    };
    for (let i=0; i<h; ++i) {
      const v=z+i;
      const a=trace(v,-.84), b=trace(v,.84), c=trace(v+1,.84), d=trace(v+1,-.84);
      if (![a,b,c,d].every(([u,y,w])=>Number.isFinite(y) && room(u,w,0))) continue;
      quad(gravel,a,d,c,b);
      if (i%2===0) {
        const p=trace(v+random(),random()*1.88-.94);
        if (Number.isFinite(p[1])) mound(p,.13+random()*.28,.22,gravel,i%4 ? white : sand);
      }
    }
  }
  // Edge of the flyover bank follows the freeway curve. The palms
  // alternate in depth so the fluted and cylindrical posts remain visible.
  for(let z=14480;z<14574;z+=7.8) {
    const x=samplePalm(crossing.north,z)[1]+16.7+Math.sin(z*.42)*1.17;
    grove(x,z,6.35+random()*2.12);
  }
  riprap(7096,14495,62);
  riprap(7115,14552,89);
  riprap(-7.4,14531,99,true);
  for (let z=14536; z<14629; z+=6.5) {
    const x=samplePalm(plan.entry,z)[1];
    ground(x-9.7,z,1.3,p=>bush(p,1.1,random()<.4));
    ground(x-4.4,z,1,p=>agave(p,.94));
  }
  for (const z of [14547,14563,14580,14592,14614]) grove(samplePalm(plan.entry,z)[1]-7,z,8.6);
  for (const [x,z,h] of [[7114,14559,8.8],[7111,14568,8.1],[7118,14578,9.6],
    [7111,14588,10.2],[7119,14600,8.8],[7126,14609,9.8],[7118,14617,9.1],
    [7127,14627,10.4],[7131,14634,8.3],[7113,14634,9.5],
    [7122,14684,9.5],[7131,14688,8.4],[7129,14701,10.1],
    [7031,14610,9.5],[7037,14623,8.2],[7029,14637,10.4],
    [7028,14687,9.8],[7036,14694,8.6]]) grove(x,z,h);
  for (const [x,z,h] of [[7123,14587,6.7],[7122,14623,6.1],[7112,14606,5.5],
    [7030,14629,6.7],[7029,14681,6.5],[7118,14690,5.6]]) oak(x,z,h);
  for (const [l,r,a,b] of [[7109,7135,14577,14643],[7118,7135,14680,14704],
    [7023,7041,14601,14643],[7023,7040,14680,14702]]) {
    for (let z=a; z<b; z+=5.1) for (let x=l; x<r; x+=5.2) {
      const u=x+1.9*random(), v=z+1.6*random(), planting=random();
      if (planting<.48) ground(u,v,1.75,p=>bush(p,.82+.61*random(),random()<.58));
      else if (planting<.73) ground(u,v,1.1,p=>agave(p,.68+random()*.42));
      else ground(u,v,.65,p=>tuft(p,.6));
    }
  }

  // Carry the flowering slope down to the portal. Leave an unplanted
  // shoulder next to the solid line and a gap under the bicycle deck.
  for(let i=0;i<11;i++) {
    const z=14679.5+i*1.57;
    const edge=samplePalm(crossing.north,z)[1]+9;
    for(const d of [4.3,7.1,10.4]) {
      ground(edge+d,z,1.55,p=>bush(p,1.25+random()*.38,d===7.1 || random()<.58));
    }
  }
  for(const [x,z,h] of [[7114,14683,9.3],[7119,14686,8.5],[7125,14691,8.8],
                         [7100,14542,7.9],[7099,14522,7.65],[7095,14507,7.55]]) grove(x,z,h);
  // Plant the cut itself. A constant offset from the painted edge becomes
  // too narrow where the trail crosses the ramp diagonally. Test the full
  // crown against each segment of the outside stripe, including the bend.
  function awayFromTrail(x:number, z:number, clearance:number) {
    if(Math.abs(z-samplePalm(cycle.route,x)[2])<=samplePalm(cycle.widths,x)[1]) return false;
    for(let i=1;i<cycle.route.length;i++) {
      const [a,,b]=cycle.route[i-1], [c,,d]=cycle.route[i];
      if (a>x+clearance || c<x-clearance) continue;
      const from=samplePalm(cycle.widths,a)[1],to=samplePalm(cycle.widths,c)[1];
      for(const side of [-1,1]) {
        const dx=c-a,dz=d-b+side*(to-from);
        const u=x-a,v=z-b-side*from;
        const t=Math.max(0,Math.min(1,(u*dx+v*dz)/(dx*dx+dz*dz)));
        if(Math.hypot(u-t*dx,v-t*dz)<clearance) return false;
      }
    }
    return true;
  }

  // Repeat the low green border with clusters of flowering shrubs higher
  // up both banks. Allow for the whole crown and the deck's rising grade.
  for(const side of [-1,1]) for(let band=0;band<3;band++) {
    for(let x=cycle.crossing[1]+.3+band*.47; x<cycle.rejoin[0]; x+=.88+.65*random()) {
      const [,,center]=samplePalm(cycle.route,x);
      const z=center+side*(samplePalm(cycle.widths,x)[1]+1.68+band*1.68+.42*random());
      const p=hillPoint(x,z);
      const size=band===0 ? .48+random()*.24 : .86+random()*.54;
      const radius=1.16*size;
      if(!Number.isFinite(p[1]) || !awayFromTrail(x,z,radius+.16)) continue;
      if(z-radius<samplePalm(plan.hill,x)[1] || z+radius>samplePalm(slip,x-radius)[2]) continue;
      if(!awayFromPiers(x,z,radius) || p[1]+1.25*size>soffit(x-radius)-.25) continue;
      if(band===0 && random()<.47) agave(p,size);
      else bush(p,size,band===1 || random()<.38);
    }
  }
  // A shallow strip of river stones follows the roots. Leave a clean
  // setback at the path and stop short of the two pavement crossings.
  for(const side of [-1,1]) for(let x=cycle.crossing[1]+.5; x<cycle.rejoin[0]; x+=.29+.37*random()) {
    const [,,c]=samplePalm(cycle.route,x);
    const p=hillPoint(x,c+side*(samplePalm(cycle.widths,x)[1]+.94+.48*random()));
    if (!Number.isFinite(p[1]) || p[2]<samplePalm(plan.hill,x)[1]+.27 ||
        p[2]>samplePalm(slip,x-.5)[2]-.6 || !awayFromTrail(x,p[2],.43) || !awayFromPiers(x,p[2],.43)) continue;
    const r=.105+random()*.15;
    mound(p,r,r*.84,gravel,random()<.26?white:sand);
    if(random()<.33) tuft(p,.21+random()*.18);
  }
  // Root the low palms' companion planting in the fitted bank instead
  // of extending a second decorative surface over the joint.
  for(let x=6832; x<6860; x+=3) {
    const [,,c,w]=samplePalm(crossing.flyover,x);
    const [,,z,r]=samplePalm(crossing.low,x);
    const gap=z-r-c-w;
    if(gap<1.6) continue;
    const at=(t:number)=>hillPoint(x,c+w+gap*t);
    bush(at(.56),.46,random()<.78);
    agave(at(.33),.37);
    mound(at(.78),.21,.18,gravel,white);
  }
  // Follow the south ramp around the planted shoulder. Start the fan
  // palms only where both the flyover fascia and the rider are clear.
  // Seat the roots on the fitted triangles, including the steep section
  // where the roadway starts downhill beside the bridge abutment.
  for(const [x,setback,h] of [[6914,3.2,6.2],[6919,3.7,8.4],[6924,4.23,6.8],
    [6929,3.6,8.5],[6934,4.9,6.9],[6938,4.2,7.6],[6942,5.4,8.3],
    [6946,4.3,5.8],[6955,6.4,7.5],[6959,11.4,5.9],[6964,16.2,6.3]]) {
    const z=samplePalm(slip,x)[2]-setback;
    const root=hillPoint(x,z);
    if(Number.isFinite(root[1]) && awayFromTrail(x,z,2.75)) palm(root,h);
  }
  // Keep the yield sight line open. Run flowering patches and loose
  // stone alongside the yellow line on the downhill side of the turn.
  for(let x=6910;x<6956;x+=1.7) {
    const edge=samplePalm(slip,x)[2];
    const p=hillPoint(x,edge-1.46-random()*.65);
    if(!Number.isFinite(p[1]) || !awayFromTrail(x,p[2],1.25)) continue;
    if(random()<.31) agave(p,.66+.18*random());
    else bush(p,.48+.41*random(),Math.cos((x-6893)*.39)>.1);
    for(let i=0;i<3;i++) {
      const a=x+.48*i, rock=hillPoint(a,samplePalm(slip,a)[2]-1.03-random()*.32);
      if(!Number.isFinite(rock[1]) || !awayFromTrail(a,rock[2],.4)) continue;
      mound(rock,.12+random()*.16,.17,gravel,random()<.5?sand:white);
    }
  }
  // Keep the view to the first exposed column and the yield signs open.
  // Two staggered rows of low planting wrap the taper of the abutment.
  for(let i=0;i<8;i++) {
    const x=6865+i*3.35;
    const inside=(u:number,d:number)=>hillPoint(u,samplePalm(slip,u)[2]-d);
    agave(inside(x,1.08),.44+.09*(i%3));
    bush(inside(x+.76,1.96+.36*(i%2)),.67+.06*(i%3),i%4!==2);
  }
  // Low groups follow the slope beyond the crossing. The central group
  // ends below the rising soffit, clear of the second column.
  for (const [x,z] of [[6947,14690],[6951,14696],[6941,14693],[6944,14700]]) {
    bush(hillPoint(x,z),.92,true);
    bush(hillPoint(x+1.32,z-.61),.74,random()<.6);
    agave(hillPoint(x-.67,z+1.43),.57);
    for(let i=0;i<5;i++) {
      const rock=hillPoint(x-1.4+.57*i,z-1.18-.39*random());
      mound(rock,.17+.21*random(),.18,gravel,sand);
    }
  }
  // Follow the continuous approach on both slopes. Keep the lower
  // south row back from the yield line and the short span to the pier.
  for(const [x,h,side] of [[6862,6.9,-3.5],[6869,7.8,-3.5],[6876,6.3,-3.5],[6882,7.9,-3.5],
                           [6877,4.1,2.04],[6882,4.5,2.2],[6887,4.2,2.45]]) {
    const [,,c,w]=samplePalm(crossing.flyover,x);
    palm(hillPoint(x,c+Math.sign(side)*w+side),h);
  }
  return finish();
}
