// Synthetic World Builder layout for isolated street handoff and replay.
import { emptyLayout, layoutJSON } from "../../src/worldBuilder/document/layoutDocument.ts";
import { placeSceneKit } from "../../src/worldBuilder/generation/sceneKits.ts";

export const blockId = "junction-block";
export const placements = [
  { kit: "circle-t", cursor: [100, 4, 582.65] },
  { kit: "street-access-2", cursor: [100.5, 4.2, 494] },
];

export function emptyJunctionBlock() {
  return {
    ...emptyLayout("coastal_district"), title: "Junction Block", repeat: false, spawns: [],
    groups: [
      { id: "district", kind: "district", name: "Test district", parentId: null, objectIds: [] },
      { id: blockId, kind: "block", name: "Junction Block", parentId: "district", objectIds: [] },
    ],
  };
}

export function junctionBlockLayout() {
  let doc = emptyJunctionBlock();
  for (const { kit, cursor } of placements) {
    doc = placeSceneKit(doc, kit, blockId, cursor, 0, 2).layout;
  }
  return layoutJSON(doc);
}

// Saved block fixture, game metres. Each sample is [x, z, heading radians]
// with zero along +X and a positive turn toward -Z.
export function junctionBlockParkingApproach(bay) {
  const [bayX,,bayZ]=bay.position, aisleZ=494, radius=4.5;
  const poses=[];
  for (let x=103;x<bayX-radius;x+=.25) poses.push([x,aisleZ,0]);
  for (let step=0;step<=36;step++) {
    const angle=step*Math.PI/72;
    poses.push([bayX-radius+radius*Math.sin(angle),aisleZ-radius+radius*Math.cos(angle),angle]);
  }
  for (let z=aisleZ-radius-.25;z>bayZ;z-=.25) poses.push([bayX,z,Math.PI/2]);
  poses.push([bayX,bayZ,Math.PI/2]);
  return poses;
}

if (import.meta.main) process.stdout.write(junctionBlockLayout());
