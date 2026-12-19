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

// Connect the saved street's directed lane endpoints to N1. Back out onto the
// return lane, then change to forward travel with the car still facing +Z.
export function junctionBlockStreetTrip(bay, inbound, outbound) {
  const radius = 4.5, aisleZ = 494;
  const parking = junctionBlockParkingApproach(bay);
  function straight(a, b) {
    const steps = Math.ceil(Math.hypot(b[0]-a[0], b[1]-a[1]) / .25);
    return Array.from({length: steps}, (_, i) => [
      a[0]+(b[0]-a[0])*i/steps, a[1]+(b[1]-a[1])*i/steps, a[2],
    ]);
  }
  const entryX = inbound.start.x, returnX = outbound.end.x;
  const entryArc = [], reverseArc = [];
  for (let i = 0; i <= 36; i++) {
    const t = Math.PI/2*i/36;
    entryArc.push([entryX+radius*(1-Math.cos(t)), aisleZ+radius*(1-Math.sin(t)), Math.PI/2-t]);
    reverseArc.push([returnX+radius*(1-Math.sin(t)), aisleZ-radius*(1-Math.cos(t)), -t]);
  }
  const entryTie = entryArc.at(-1);
  const next = parking.findIndex(p => p[0]>entryTie[0]);
  if (next < 0 || parking[next][2] !== 0 || parking[next][1] !== aisleZ) {
    throw Error("Street turn must meet the straight parking aisle");
  }
  const back = [...parking].reverse();
  const stop = reverseArc.at(-1);
  const end = [returnX, outbound.end.z, -Math.PI/2];
  return {
    entry: [...straight([entryX,inbound.start.z,Math.PI/2], entryArc[0]), ...entryArc.slice(0,-1),
      ...straight(entryTie,parking[next]), ...parking.slice(next)],
    reverse: [...back, ...straight(back.at(-1),reverseArc[0]).slice(1), ...reverseArc],
    departure: [...straight(stop,end),end],
  };
}
