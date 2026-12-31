import seats from "../../../avenlab-server/src/world/palmSeats.json" with { type: "json" };
import { BufferGeometry, Float32BufferAttribute } from "three";
import plan from "../../../avenlab-server/src/world/palmCrossing.json" with { type: "json" };
import north from "../../../avenlab-server/src/world/palmNorth.json" with { type: "json" };
import { avenuePaint, samplePalm } from "./palmAvenue.ts";
import { palmGarden } from "./palmGarden.ts";
import { palmNorthGarden } from "./palmNorthGarden.ts";
import { palmBridge, northBridge } from "./palmStructure.ts";
import { palmEmbankment } from "./palmEmbankment.ts";
import { palmNorth, onNorthDeck } from "./palmNorth.ts";
import { palmCycle } from "./palmCycle.ts";
import { loopCut, onPalmBranch, palmLoop } from "./palmLoop.ts";
import { palmSignals } from "./palmSignals.ts";

type P = number[];
type Layer = { layer: number; geometry: BufferGeometry };
const ease = (v: number) => {
  const t = Math.max(0, Math.min(1,v));
  return t*t*(3-2*t);
};

// Same selective grade as regional_mixed_room/crossing.rs. Never raise
// the through lanes or either low approach when the upper ramp climbs.
export function crossingY(x:number, y:number, z:number, road:boolean) {
  if (!road) y=loopCut(x,y,z);
  if (road && y>12 && x>=6935.635 && x<=7002.65 && z>=14672 && z<=14695)
    y+=.45*ease((x-6935.635)/25)*ease((7002.65-x)/42.015);
  if (x<6958 || x>7155 || z<14500 || z>14927) return y;
  if (!road) {
    // Ease the tight bridge cut out to full-width shoulders. Keep the
    // southbound slip backing clear to its last row, then round the end.
    const open = ease((z-14676)/32);
    const cut = ease(1+(x-7043)/(14+18*open))*ease(1+(7098-x)/(12+20*open))
      *ease((z-14559)/16)*ease((14927-z)/32);
    return y - cut*Math.max(0, y-1.95);
  }
  if (x<=7118 && z<=14694.5 && y>4 && (x>7040 || y>12))
    return y + 5.3*ease((x-6958)/82)*ease((z-14500)/82);
  return y;
}

export function onPalmDeck(x:number, z:number) {
  if (onNorthDeck(x,z) || onPalmBranch(x,z)) return true;
  if (x>=6515.635 && x<=7238) {
    const [,,,north,south] = samplePalm(plan.stations,x);
    if(z>=north && z<=(x>6760 && x<6780 ? 14667.3 : south)) return true;
    for(const rows of [plan.flyover,plan.low,plan.bike]) {
      if(rows===plan.bike && x>7139 && x<7181) continue;
      if(x<rows[0][0] || x>rows[rows.length-1][0]) continue;
      const [,,center,half=1.5] = samplePalm(rows,x);
      if(Math.abs(z-center)<=half) return true;
    }
  }
  for(let i=1;i<plan.lowJoin.length;i++) {
    const a=plan.lowJoin[i-1],b=plan.lowJoin[i];
    const dx=b[0]-a[0], dz=b[2]-a[2];
    const t=Math.max(0,Math.min(1,((x-a[0])*dx+(z-a[2])*dz)/(dx*dx+dz*dz)));
    if(Math.hypot(x-a[0]-t*dx,z-a[2]-t*dz)<=Math.hypot(a[3]+t*(b[3]-a[3]),a[4]+t*(b[4]-a[4]))) return true;
  }
  for (const rows of [plan.south, plan.north]) for(let i=1; i<rows.length; i++) {
    const a=rows[i-1], b=rows[i];
    if (z>=a[0] && z<=b[0] && Math.abs(x-(a[1]+(b[1]-a[1])*(z-a[0])/(b[0]-a[0])))<=8.95) return true;
  }
  return false;
}

// Bounded, receipt-gated assets shared by the driving camera and map view.
// The native provider cuts the same top faces into its 10 m cells.
export function palmCrossing(exit4=false): Layer[] {
  const faces = new Map<number, number[]>();
  const tri = (layer:number,a:P,b:P,c:P) => {
    let list=faces.get(layer);
    if (!list) { list=[]; faces.set(layer,list); }
    list.push(...a,...b,...c);
  };
  const quad = (layer:number,a:P,b:P,c:P,d:P) => {
    tri(layer,a,b,c); tri(layer,a,c,d);
  };
  const bank=([x,y,z]:P)=>[x,loopCut(x,y,z),z];
  for(const [a,b,c] of plan.banks) tri(5,bank(a),bank(b),bank(c));
  for(const [a,b,c] of seats.soil) tri(5,a,b,c);
  // Identical top triangles and diagonal to the native collision page.
  for(let i=1;i<plan.stations.length;i++) {
    const a=plan.stations[i-1], b=plan.stations[i];
    const at=([x,y,crest,,,,,slope]:P,z:number)=>[x,y-Math.abs(z-crest)*slope,z];
    quad(2,at(a,a[3]),at(a,a[2]),at(b,b[2]),at(b,b[3]));
    quad(2,at(a,a[2]),at(a,a[0]===6760?14667.3:a[4]),at(b,b[4]),at(b,b[2]));
  }
  for (const rows of [plan.flyover,plan.low,plan.lowJoin]) {
    const edge=([x,y,z,a=1.5,b]:P,d:number)=>b===undefined?[x,y,z+d*a]:[x+d*a,y,z+d*b];
    for(let i=1;i<rows.length;i++) {
      const a=rows[i-1], b=rows[i];
      quad(rows===plan.flyover && a[0]>=6860?7:2,edge(a,-1),edge(a,1),edge(b,1),edge(b,-1));
    }
  }
  for (const rows of [plan.south,plan.north]) for(let i=1;i<rows.length;i++) {
    const [a,b]=[rows[i-1],rows[i]];
    const crown=rows===plan.north && i===1;
    const point=([z,x,y]:P,d:number,h=0)=>{
      if(crown) {
        const t=(z-a[0])/(b[0]-a[0]);
        y=samplePalm(north.crown,d)[1]*(1-t)+b[2]*t;
      }
      return [x+d,y+h,z];
    };
    if(crown) {
      for(let j=1;j<north.crown.length;j++) {
        const l=north.crown[j-1][0],r=north.crown[j][0];
        quad(2,point(a,l),point(b,l),point(b,r),point(a,r));
      }
    } else quad(2,point(a,-8.95),point(b,-8.95),point(b,8.95),point(a,8.95));
    for (const d of [-7.3,-3.65,0,3.65,7.3]) {
      const taper = rows===plan.north && d===7.3 &&
        ((a[0]>=14884 && b[0]<=14950) || (b[0]<=14230));
      const dashed = (rows===plan.south && d===-7.3 && b[0]>14622 && a[0]<14765) || taper || Math.abs(d)<7 || (rows===plan.south && d===-7.3 && b[0]>=14820);
      // Use one dash phase across stations, including the final merge.
      const start=dashed ? Math.floor(a[0]/10)*10 : a[0];
      for (let z=start;z<b[0];z+=dashed?10:b[0]-a[0]) {
        if(dashed && z+3<=a[0]) continue;
        const row=(v:number)=>a.map((u,j)=>u+(b[j]-u)*(v-a[0])/(b[0]-a[0]));
        const p=row(Math.max(z,a[0])), q=row(dashed?Math.min(z+3,b[0]):b[0]);
        // Leave the outside edge open along the southbound merge.
        if (rows===plan.south && d===-7.3 && z>=14819) continue;
        const median = d===(rows===plan.south?7.3:-7.3);
        quad(median?4:3,point(p,d-.075,.025),point(q,d-.075,.025),point(q,d+.075,.025),point(p,d+.075,.025));
      }
    }
  }
  const layers: Layer[] = [];
  for (const [layer, vertices] of faces) {
    const geometry=new BufferGeometry();
    geometry.setAttribute("position",new Float32BufferAttribute(vertices,3));
    geometry.computeVertexNormals();
    geometry.computeBoundingSphere();
    if(layer===7) geometry.name="Palm flyover pavement";
    layers.push({layer, geometry});
  }
  layers.push(...palmSignals(), ...avenuePaint(), ...palmBridge(14647.5,14671.5),
    ...palmGarden(), ...palmNorthGarden(), ...palmEmbankment(), ...palmNorth(), ...northBridge(exit4),
    ...palmLoop(), ...palmCycle());
  return layers;
}
