import type { LayoutObject, V3 } from "../document/layoutDocument.ts";

// Match the grid mesh transform. Height is anchored at the object's base.
export function gridSurvey(item: LayoutObject, index: number) {
  const grid = item.terrain;
  if (!grid || !Number.isInteger(index) || !grid.points[index]) return;
  const { columns, points } = grid;
  const angle = item.yaw * Math.PI / 180;
  const c = Math.cos(angle), s = Math.sin(angle);
  function world([u, v, w]: V3): V3 {
    const x = u * item.size[0], z = w * item.size[2];
    return [item.position[0] + c*x + s*z, item.position[1] + v*item.size[1],
      item.position[2] - s*x + c*z];
  }
  const point = world(points[index]);
  const row = Math.floor(index / columns);
  const column = index % columns;
  const street = columns === 2 && (!!grid.traffic || grid.trail === true);
  const result = { point, row, column };
  if (!street) return { ...result, section: undefined };
  const a = world(points[row*2]), b = world(points[row*2+1]);
  const width = Math.hypot(b[0]-a[0], b[2]-a[2]);
  return { ...result, section: { width, rise: b[1]-a[1] } };
}

// The offset is explicit because vertical registration belongs to each source.
export function compareHeight(y: number, source: string, offset: string) {
  if (!source.trim() || !offset.trim()) return;
  const expected = Number(source) + Number(offset);
  if (!Number.isFinite(expected) || !Number.isFinite(y)) return;
  return { expected, residual: y - expected };
}
