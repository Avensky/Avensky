import type { LayoutObject, V3 } from "../document/layoutDocument.ts";
import { terrainPatch } from "../document/terrainGrid.ts";
import { capSteps, north, portalScale, radius, ridgeSteps, south } from "./alpineAlignment.ts";
import { shapeWestBank, switchbackAlignment } from "./alpineSwitchbacks.ts";
import { colliderBox } from "./excavation.ts";
import type { PassRecipe } from "./mountainPass.ts";

function ease(t: number) {
  const k = Math.max(0, Math.min(1,t));
  return k*k*(3-2*k);
}

// The same cross sections wrap the turns and continue along the ridge.
// Leave a wide, level bench under each road, including its outer rail.
const outside = [11,14,24,36,56,84,125,170];
const base = -.36;

export type AlpineRecipe = PassRecipe & { outerRidges?: boolean; openForest?: boolean; switchbacks?: boolean };

export function alpineTerrain(path: V3[], recipe: AlpineRecipe, start: number, bank: number, exit: number, planOnly=false) {
  // Reuse the inner slope triangle budget for the switchback shoulders.
  // The arc and straight banks must use the same columns at both seams.
  const inside = recipe.switchbacks ? [-100,-80,-60,-32,-14,-11] : [-100,-80,-60,-44,-32,-24,-14,-11];
  const {seed,biome} = recipe;
  const rockOnly = biome === "desert", hills = biome === "hills";
  const green = rockOnly ? "#b1835b" : hills ? "#789455" : "#597348";
  const ground: LayoutObject[] = [], scenery: LayoutObject[] = [];
  const sites: V3[] = [];
  let state = seed;
  const random = () => ((state = (Math.imul(state,1664525)+1013904223) >>> 0)/4294967296);
  const phase = random()*Math.PI*2;

  // Extend the existing edge rows without resampling the inner district.
  // Both adjoining tiles evaluate a common endpoint with the same direction.
  // The tree RNG and all original terrain objects stay unchanged.
  const outer: LayoutObject[] = [];
  function extend([x,y,z]: V3, dx: number, dz: number): V3[] {
    return [0,60,120,180].map((d): V3=>{
      const u = x+dx*d, v = z+dz*d;
      const fold = .36*Math.sin(.026*u+.018*v+phase) + .23*Math.cos(.049*v-.031*u-phase)
        + .12*Math.sin(.092*v+.067*u);
      const rise = (hills ? 44 : 135)*Math.sin(d*Math.PI/250)*(1+fold);
      return [u,y+rise,v];
    });
  }
  function outerTiles(id: string, rows: V3[][]) {
    const middle = Math.floor(rows.length/2);
    for (const [i,half] of [rows.slice(0,middle+1),rows.slice(middle)].entries()) {
      outer.push(terrainPatch("outer-"+id+"-"+i,"Outer ridge",half,
        rockOnly ? "#9b7651" : hills ? green : "#73766a","terrain-grid",rockOnly ? "dirt" : "grass"));
    }
  }

  function patch(id: string, name: string, rows: V3[][], plant = false) {
    if (planOnly) return;
    ground.push(terrainPatch(id,name,rows,green,"terrain-grid",rockOnly ? "dirt" : "grass"));
    if (!plant) return;
    // Interpolate on the rendered triangle, using the physics diagonal.
    for (let i=1; i<rows.length; i++) for (let j=1; j<rows[i].length; j++) {
      const a=rows[i-1][j-1], b=rows[i][j-1], c=rows[i-1][j], d=rows[i][j];
      const u=random(), v=random();
      const p = a.map((x,l)=>u+v<=1 ? x*(1-u-v)+b[l]*u+c[l]*v :
        d[l]*(u+v-1)+b[l]*(1-v)+c[l]*(1-u)) as V3;
      const [x,y,z] = p;
      if (y < -3 || (Math.abs(x)<19 && z>south-14 && z<north+14) ||
          (x>-14 && x<85 && z>south-18 && z<start+23)) continue;
      if (alignment.some(q=>Math.hypot(q[0]-x,q[2]-z) < 16)) continue;
      sites.push(p);
    }
  }

  function height(x: number,z: number,road: number,offset: number) {
    const folds = Math.sin(.023*z+.019*x+phase) + .54*Math.cos(.051*z-.04*x+phase)
      + .24*Math.sin(.098*z+.07*x);
    const shelf = x>0 ? ease((Math.abs(z-south-6)-29)/20) + ease((x-86)/35) : 1;
    const slope = offset>0 ? Math.min(1,shelf)*Math.pow(Math.max(0,(offset-14)/156),.86)
      * (hills ? 38 : 108)*(1+.37*folds) : 0;
    return base + slope + road*(1-ease((-offset-14)/86));
  }

  // The valley floor rises to the abutments. The portal slots stay open
  // through the sloping approaches. Only the enclosed bore gets a cover.
  const roof = bank+60*portalScale, open = exit-60*portalScale;
  function east(x: number,z: number): V3 {
    const distance = Math.abs(x);
    const bed = -13*Math.min(1,Math.max(0,Math.min(z-start,bank-z)/34));
    const cover = z<=roof || z>=open ? 0 : Math.sin(Math.PI*(z-roof)/(open-roof))*(hills?14:48);
    const shore = 35 + 7*Math.sin(.06*z+phase);
    const river = bed * (1-ease((distance-shore)/38));
    const garage = x>0 ? ease((z-start-14)/14) : 1;
    return [x,height(x,z,0,x)+river*garage+cover*(1-ease((distance-11)/82)),z];
  }
  const ridge = path.slice(capSteps,capSteps+ridgeSteps+1).reverse();
  const stations = [south,start,bank,roof,open,north];
  const west: V3[][] = [], eastBank: V3[][] = [];
  for (let k=1; k<stations.length; k++) {
    const from = stations[k-1], to = stations[k];
    const zs = [from,...ridge.map(p=>p[2]).filter(z=>z>from && z<to),to];
    if (from===bank || from===open) {
      for (const side of [-1,1]) patch("lip-"+k+"-"+side,"Portal shoulder",
        zs.map(z=>(side<0 ? [-11,-6] : [6,11]).map(x=>east(x,z))));
    } else {
      patch(from===roof ? "mountain-cover" : "floor-"+k,from===roof ? "Tunnel ridge" : "Valley floor",zs.map(z=>[east(-11,z),east(11,z)]));
    }
    for (const z of zs.slice(k===1 ? 0 : 1)) {
      const t = (z-south)/(north-south)*ridgeSteps, i = Math.min(Math.floor(t),ridgeSteps-1);
      const [rx,ry] = ridge[i].map((v,j)=>v+(ridge[i+1][j]-v)*(t-i));
      const row: V3[] = [];
      for (const d of [...inside,0,...outside].reverse()) {
        // Compress only the inner, distant bank on the tightest bends.
        const x = rx-d+Math.max(0,(-d-24)/76)*(-2*radius-rx);
        row.push([x,height(x,z,ry,d),z]);
      }
      west.push([...row,[-radius,base,z],...inside.map(x=>east(x,z))]);
      eastBank.push(outside.map(x=>east(x,z)));
    }
  }
  const alignment = recipe.switchbacks ? switchbackAlignment(path,west) : path;
  if (planOnly) return {alignment,ground,outer,scenery};
  if (recipe.switchbacks) shapeWestBank(west,alignment);
  // Split the long banks at a shared station to stay within the 512 m
  // piece limit. Plant each cell once, including both sides of the seam.
  for (const [id,name,rows] of [["ridge-bank","Skyline slope",west],["river-bank","River slope",eastBank]] as const) {
    const middle = Math.floor(rows.length/2);
    patch(id+"-south",name,rows.slice(0,middle+1),true);
    patch(id+"-north",name,rows.slice(middle),true);
  }
  if (recipe.outerRidges) {
    outerTiles("west",west.map(row=>extend(row[0],-1,0).reverse()));
    outerTiles("east",eastBank.map(row=>extend(row.at(-1)!,1,0)));
  }
  ground.push(colliderBox("pass-river","coastal-water-visual",[0,-4.1,(start+bank)/2],
    [180,.1,bank-start-20],"#356b78",0,false));

  // Polar rows fan out at the bends. Fill just the semicircular ends
  // of the meadow. The ridge grid already covers the valley between them.
  for (const side of [1,-1]) {
    const center = side===1 ? north : south;
    const angle = (i: number) => Math.PI*(side===1 ? i : capSteps-i)/capSteps;
    const rows = Array.from({length:capSteps+1},(_,i)=>{
      const theta = angle(i);
      const y = path[(side===1 ? 0 : capSteps+ridgeSteps)+i][1];
      return [...inside,0,...outside].map((d): V3=>{
        const r = radius+d, x = -radius+r*Math.cos(theta);
        const z = center + side*(r-.55*Math.max(0,r-radius-24))*Math.sin(theta);
        return [x,height(x,z,y,d),z];
      });
    });
    for (const half of [0,1]) patch("bend-"+side+"-"+half,"Mountain slope",
      rows.slice(half*capSteps/2,(half+1)*capSteps/2+1),true);
    if (recipe.outerRidges) outerTiles(side===1 ? "north" : "south",rows.map((row,i)=>
      extend(row.at(-1)!,Math.cos(angle(i)),side*Math.sin(angle(i)))));
    const arc = rows.map(r=>r[0]);

    const left = arc.slice(0,capSteps/2+1);
    const right: V3[] = [[-radius,base,center],...arc.slice(capSteps/2+1).reverse()];
    patch("meadow-"+side,"Valley meadow",[left,right]);
  }

  const target = rockOnly ? 160 : hills ? 370 : 880;
  const count = Math.min(target,sites.length);
  for (let i=0; i<count; i++) {
    const p = sites[Math.floor(i*sites.length/count)];
    const rock = rockOnly || random()<.11;
    const h = rock ? 2+random()*8 : 7+random()*12, w = rock ? h*1.35 : h*(.33+random()*.12);
    p[1] -= rock ? h*.35 : .28;
    scenery.push(colliderBox("ridge-prop-"+i,rock ? "scenic-rock" : "scenic-pine",p,[w,h,w],
      rock ? (rockOnly ? "#995f42" : "#707569") : ["#224d39","#355934","#43673c"][i%3],random()*360,false));
  }
  // Select after planting, keeping the exact ID, transform and tint of
  // each retained prop. This leaves space for a graded road and its rails.
  const thin = recipe.openForest && biome==="forest" && scenery.length>560;
  return { alignment,ground,outer,scenery:thin
    ? Array.from({length:560},(_,i)=>scenery[Math.floor(i*scenery.length/560)])
    : scenery };
}
