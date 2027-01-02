import road from "../../../avenlab-server/src/world/ibEighth.json" with { type:"json" };
import plan from "../../../avenlab-server/src/world/ibFurniture.json" with { type:"json" };
import { streetBlockKey } from "../worldBuilder/roads/streetBlockStream.ts";

export const padSize=plan.pad;
export const furnitureSites=plan.sites.map(({id,station,model,side})=>{
  const [cx,h,z]=road.guides[2][station];
  const x=cx+side*plan.offset;
  // All three authored fronts point along local +X before the library root transform.
  return {id,x,y:h+plan.lift,z,yaw:side>0?Math.PI:0,model:plan.models[model],block:streetBlockKey(x,z)};
});

export function furnitureBatches(){
  const result=new Map<string,typeof furnitureSites>();
  for(const site of furnitureSites){
    const key=site.block+":"+site.model.node;
    const batch=result.get(key)??[];
    batch.push(site);
    result.set(key,batch);
  }
  return result;
}
