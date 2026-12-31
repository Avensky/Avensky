import { partTransform, type LayoutObject, type LayoutPart, type V3 } from "../document/layoutDocument.ts";
import { terrainIndices } from "../document/terrainGrid.ts";
import { localBounds } from "../roads/layoutSnapping.ts";

// Initial authoring-view tuning, not a measured device or physics budget.
// A distinct exit threshold prevents detail from churning during a pinch.
export const EDITOR_OVERVIEW_ENTER_METRES = 2000;
export const EDITOR_OVERVIEW_EXIT_METRES = 1600;

export function nextEditorOverview(previous: boolean, viewSpan: number) {
  // An unresolved lens keeps its previous visual tier, including the cheap
  // cold-start tier. Precision overrides must not overwrite distance history.
  if (!Number.isFinite(viewSpan) || viewSpan <= 0) return previous;
  return previous ? viewSpan >= EDITOR_OVERVIEW_EXIT_METRES : viewSpan > EDITOR_OVERVIEW_ENTER_METRES;
}

export type OverviewPart = {
  id: string; shape: LayoutPart["shape"]; position: V3; size: V3;
  yaw: number; rise: number; color: string;
};
export type OverviewTerrain = {
  id: string; positions: V3[]; indices: number[]; color: string;
};

/** Complete source coverage; no first-N portrait limit, asset requests, generated
 * lamps/rails, materials, physics, document mutations or saved-ID allocation.
 * Native support is never inferred from this intentionally coarse art. */
export function editorOverviewGeometry(objects: readonly LayoutObject[], exclude?: string | null) {
  const parts: OverviewPart[] = [], terrain: OverviewTerrain[] = [], ids: string[] = [];
  for (const item of objects) {
    if (item.id === exclude) continue;
    ids.push(item.id);
    if (item.terrain) {
      const angle = item.yaw * Math.PI / 180, c = Math.cos(angle), s = Math.sin(angle);
      terrain.push({ id: item.id, color: item.color, indices: terrainIndices(item.terrain),
        positions: item.terrain.points.map(([x, y, z]) => [
          item.position[0] + x * item.size[0] * c + z * item.size[2] * s,
          item.position[1] + y * item.size[1],
          item.position[2] - x * item.size[0] * s + z * item.size[2] * c,
        ] as V3) });
    } else if (item.parts.length && !item.model && !item.vehicle) {
      for (const part of item.parts) parts.push({ id: item.id, shape: part.shape,
        ...partTransform(item, part), rise: (part.rise ?? 0) * item.size[1], color: part.color ?? item.color });
    } else {
      // Registered bounds preserve offset pivots and source base elevation.
      // A model proxy must not decode the model merely to find its footprint.
      const bounds = localBounds(item), yaw = item.yaw * Math.PI / 180;
      const center = bounds.min.map((v, i) => (v + bounds.max[i]) / 2) as V3;
      const c = Math.cos(yaw), s = Math.sin(yaw);
      parts.push({ id: item.id, shape: "box", yaw, rise: 0, color: item.color,
        position: [item.position[0] + center[0] * c + center[2] * s,
          item.position[1] + center[1], item.position[2] - center[0] * s + center[2] * c],
        size: bounds.min.map((v, i) => Math.max(.01, bounds.max[i] - v)) as V3 });
    }
  }
  return { ids, parts, terrain };
}
