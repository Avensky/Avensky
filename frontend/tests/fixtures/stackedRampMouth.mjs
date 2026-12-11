import { syntheticRampMouth } from "../../src/worldBuilder/roads/rampMouth.ts";
import { terrainPatch } from "../../src/worldBuilder/document/terrainGrid.ts";

// Synthetic coincident plans. Heights and level labels are independent.
export function trial(movement, level, designHeightM) {
  const merge = movement === "merge";
  const {network,pavement,navigation} = syntheticRampMouth({movement,mainLevel:level,rampLevel:level,
    gradeAlongZ:.04,designHeightM,taperM:72,permitted:true});
  const continuations = network.links.slice(1).map(link => {
    const [x,y,z] = link.path.at(merge ? 0 : -1);
    const rows = [0,24].map(d => [-1,1].map(s => [x+s*link.widthM/2,y-.04*d,z+d]));
    if (merge) rows.reverse().forEach(row=>row.reverse());
    const arm = terrainPatch("outside-"+link.id,link.id,rows,"#45494a","terrain-grid","firm");
    arm.terrain.traffic = "one-way";
    const [from,to] = merge ? [arm.id,link.id] : [link.id,arm.id];
    const path = [-1,1].map(d=>({x,y:y-.04,z:z+d}));
    if (merge) path.reverse();
    return {link,arm,request:{from,to,level,closed:new Set()},path};
  });
  return {pavement,continuations,navigation,common:network.links[0]};
}
