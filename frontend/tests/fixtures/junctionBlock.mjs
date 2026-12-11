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

if (import.meta.main) process.stdout.write(junctionBlockLayout());
