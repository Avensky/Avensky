import { plantingSites } from "../worldBuilder/roads/intersectionMedian.ts";
import medians from "../../../avenlab-server/src/world/palmMedians.json" with {type:"json"};
import { avenueBrush } from "./palmAvenue.ts";
import { gardenBrush } from "./palmGarden.ts";

type P=number[];
type Site=[number,number,number];
const edge=(r:P,t:number,h=0):Site=>[r[0],r[1]+(r[3]-r[1])*t+h,r[2]+(r[4]-r[2])*t];
const curb=7, mulch=13, gravel=10, lip=.018;

export function palmMedians() {
  const g=avenueBrush(),plant=gardenBrush(7526,true);
  for(const [index,bed] of medians.beds.entries()) {
    const concrete=medians.concrete[index];
    const margin=(r:P)=>Math.min(.5,.24/(r[4]-r[2]));
    for(let k=1;k<bed.length;k++) {
      const a=bed[k-1],b=bed[k],u=margin(a),v=margin(b);
      const tip=concrete[k-1];
      // Close the step between a concrete cap and the lower planting
      // surface. Preserve the native diagonal through each panel.
      if(k>1 && concrete[k-2]!==tip)
        g.quad(curb,edge(a,0),edge(a,0,lip),edge(a,1,lip),edge(a,1));
      const rise=tip?lip:0;
      g.quad(tip?curb:mulch,edge(a,0,rise),edge(a,1,rise),edge(b,1,rise),edge(b,0,rise));
      for(const d of [0,1]) {
        const dir=d?-1:1;
        g.quad(curb,edge(a,d,-.18),edge(a,d,lip),edge(b,d,lip),edge(b,d,-.18));
        if(tip)continue;
        g.quad(curb,edge(a,d,lip),edge(a,d+dir*u,lip),edge(b,d+dir*v,lip),edge(b,d,lip));
        // Meet the curb at its lip and slope directly down to the soil.
        g.quad(gravel,edge(a,d+dir*u,lip),edge(a,d+dir*u*1.6),
          edge(b,d+dir*v*1.6),edge(b,d+dir*v,lip));
      }
    }
    for(const row of [bed[0],bed.at(-1)!])
      g.quad(curb,edge(row,0,lip),edge(row,1,lip),edge(row,1,-.18),edge(row,0,-.18));
    // No trunks in a pocket taper or near a pedestrian crossing. Use
    // existing registered plants so their real mesh and distant LOD agree.
    for(const {row,index,t,tree} of plantingSites(bed,concrete)) {
      const root=edge(row,t);
      if(tree) plant.palm(root,6.7+plant.random()*2.1);
      else if(index%4===1) plant.agave(root,.58+plant.random()*.18);
      else plant.bush(root,.47+plant.random()*.17,index%5<2);
    }
  }
  return [...g.finish(),...plant.finish()];
}
