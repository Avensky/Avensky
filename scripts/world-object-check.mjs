// Export public catalog metadata only. Never open vendor files or copy geometry.
import { writeFileSync } from "node:fs";
import { appItemCatalog, auditAppItemCatalog } from "../frontend/src/assets/appItemCatalog.ts";
import { SURFACE_FINISH_CATALOG } from "../frontend/src/assets/surfaceFinishCatalog.ts";
import { PIECES } from "../frontend/src/worldBuilder/document/layoutDocument.ts";
import { modelAsset } from "../frontend/src/worldBuilder/models/modelCatalog.ts";
import { searchWorldProps } from "../frontend/src/worldBuilder/props/worldPropCatalog.ts";
import { sceneKits } from "../frontend/src/worldBuilder/generation/sceneKits.ts";

export function objectInventory() {
  const audit = auditAppItemCatalog();
  if (audit.issues.length) throw Error(JSON.stringify(audit.issues));
  const props = new Map(searchWorldProps("").map(o => [o.id, o]));
  const pieces = new Map(PIECES.map(p => [p.id, p]));
  const finishes = new Map(SURFACE_FINISH_CATALOG.map(f => ["finish:" + f.id, f]));
  const contexts = new Map();
  const items = appItemCatalog().map(entry => {
    const world = entry.bindings.find(b => b.context === "world-layout");
    const prop = world && entry.kind === "object" ? props.get(world.reference) : undefined;
    const piece = prop && pieces.get(prop.id);
    if (world && entry.kind === "object" && !piece) throw Error("Unresolved binding " + entry.id);
    if (piece) contexts.set(piece.id, entry.id);
    const model = piece?.model && modelAsset(piece.model.asset);
    const finish = finishes.get(entry.id);
    const { id, kind, category, collection, label, artId, aliases, bindings, requiredAssets,
      optionalAssets, alternativeAssets, localPack, placementSupport, sizeM, targets, unsupportedContexts } = entry;
    return { id, kind, category, collection, label, artId, aliases, bindings, requiredAssets,
      optionalAssets, alternativeAssets, localPack, placementSupport, sizeM, targets, unsupportedContexts,
      role: prop?.role, family: prop?.family, delivery: prop?.delivery, sourceNode: model?.source_node,
      modelId: model?.id, lodCount: prop?.lodCount, lods: model?.lods.map(({url,sha256,lod}) => ({url,sha256,lod})),
      colliderRoles: model?.colliders.map(shape => ({ role: shape.role, triangles: shape.indices.length })),
      texture: finish?.texture, renderer: finish?.renderer, fallback: finish?.fallback,
      materialInspection: finish ? "surface-definition" : "inspect-private-model" };
  });
  const placements = sceneKits.flatMap(kit => kit.members.map((member, i) => {
    const item = contexts.get(member.piece);
    if (!item || ![member.x, member.y ?? 0, member.z, member.yaw].every(Number.isFinite))
      throw Error("Invalid scene member " + kit.id + "/" + member.piece);
    return { kit: kit.id, member: member.id ?? String(i+1), item,
      position: [member.x, member.y ?? 0, member.z], yaw: member.yaw };
  }));
  return { schema: 1, commit: process.env.GITHUB_SHA || null, counts: audit.counts, items, placements };
}

if (import.meta.main) {
  const inventory = objectInventory();
  writeFileSync("world-objects.json", JSON.stringify(inventory) + "\n");
  console.log(JSON.stringify({ ...inventory.counts, sceneMembers: inventory.placements.length }));
}
