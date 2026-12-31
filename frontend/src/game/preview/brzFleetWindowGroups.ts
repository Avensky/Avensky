import { BufferGeometry } from "three";

// Both BRZ exteriors baked the side and rear panes into opaque black trim.
// These are index offsets in the original near and medium exports, measured
// before upload. The separate windshield already has the fleet glass shader.
const layouts = [
  { vertices: 139901, indices: 299349, sides: [3495, 3960], rear: [107400, 107772] },
  { vertices: 17988, indices: 74760, sides: [1113, 1368], rear: [26097, 26196] },
] as const;
const variants = new WeakMap<BufferGeometry, BufferGeometry>();

export function brzFleetWindowGroups(source: BufferGeometry) {
  const cached = variants.get(source);
  if (cached) return cached;
  const { index, attributes: { position, color } } = source;
  if (!index || !position || !color || source.groups.length) return;
  const layout = layouts.find(item => item.indices === index.count && item.vertices === position.count);
  if (!layout) return;

  // Fail closed on a new bake or decoder order. No black trim, mirrors or
  // rubber outside the measured pane ranges should become transparent.
  for (const range of [layout.sides, layout.rear]) {
    for (let i = range[0]; i < range[1]; i++) {
      const v = index.getX(i), x = Math.abs(position.getX(v)), y = position.getY(v), z = position.getZ(v);
      if (color.getX(v) || color.getY(v) || color.getZ(v) || y < .8 || y > 1.18) return;
      if (range === layout.sides ? x < .62 || x > .79 || z < -.96 || z > .54 :
          x > .57 || z < -1.60 || z > -.87) return;
    }
  }

  // A second view shares every buffer, including the unmodified index.
  // Only this showroom view has groups. Traffic still draws its original trim.
  const view = new BufferGeometry();
  for (const [key, attribute] of Object.entries(source.attributes)) view.setAttribute(key, attribute);
  view.setIndex(index);
  let start = 0;
  for (const [from, to] of [layout.sides, layout.rear]) {
    view.addGroup(start, from - start, 0);
    view.addGroup(from, to - from, 1);
    start = to;
  }
  view.addGroup(start, index.count - start, 0);
  variants.set(source, view);
  function release() {
    source.removeEventListener("dispose", release);
    variants.delete(source);
    view.dispose();
  }
  source.addEventListener("dispose", release);
  return view;
}
