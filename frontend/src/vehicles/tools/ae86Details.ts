import { BufferAttribute, BufferGeometry, Color, MeshStandardMaterial, type Mesh, type Material } from "three";

// In this export the three wipers, seat cloth and dash controls were joined
// into multi-part primitives. Match the original topology before using ranges.
// Measured in the untransformed GLB, before the driver's door is partitioned.
const surfaces = {
  "Trim2.002": [19888, 89664, .4400],
  "Interior.002": [45180, 214224, -.5071],
  "InteriorPlastic.002": [62794, 307170, -.6013],
  "SteeringWheel.002": [11388, 44532, -.44676],
} as const;
type Surface = keyof typeof surfaces;
const variants = new WeakMap<BufferGeometry, BufferGeometry>();

export function ae86DetailSlot(mesh: Mesh, source: Material): Surface | undefined {
  if (!(source instanceof MeshStandardMaterial) || source.vertexColors ||
      source.color.getHex() !== 0xffffff || Array.isArray(mesh.material)) return;
  const name = source.name as Surface;
  // The original steering texture is a single white WebP texel. Preserve any
  // later artwork or unrecognized texture, including images still decoding.
  if (source.map) {
    const image = source.map.image as { width?: number; height?: number } | undefined;
    if (name !== "SteeringWheel.002" || mesh.name !== "SteeringWheel" ||
        image?.width !== 1 || image.height !== 1) return;
  }
  const slot = surfaces[name], geometry = mesh.geometry;
  if (!slot || geometry.hasAttribute("color")) return;
  const p = geometry.getAttribute("position");
  if (p?.count === slot[0] && geometry.index?.count === slot[1] && Math.abs(p.getX(0) - slot[2]) < .0001) return name;
}

function detailColors(source: BufferGeometry, slot: Surface) {
  const p = source.getAttribute("position");
  const rgb = new BufferAttribute(new Uint8Array(p.count * 3), 3, true);
  const tint = new Color();
  function fill(from: number, to: number, hex: number) {
    tint.setHex(hex);
    for (let i = from; i < to; i++) rgb.setXYZ(i, tint.r, tint.g, tint.b);
  }
  if (slot === "Trim2.002") {
    fill(0, p.count, 0x282c32);
    // One connected pipe and muffler precede the wipers. The angled outlet
    // has its own rolled lip and hollow return, centered in source space.
    fill(0, 2645, 0x666c72);
    for (let i = 0; i < 2645; i++) {
      if (p.getZ(i) > -1.87) continue;
      const inside = Math.hypot(p.getX(i) - .44001, p.getY(i) - .2516) < .040;
      tint.setHex(inside ? 0x141619 : 0xb0b6bc);
      rgb.setXYZ(i, tint.r, tint.g, tint.b);
    }
    // Rear arm, two front arms with blades and clips, rear blade.
    fill(2645, 12261, 0x0c0e11);
  } else if (slot === "SteeringWheel.002") {
    // Leather rim, padded horn, three exposed spokes and column boot.
    fill(0, p.count, 0x292a2d);
    fill(0, 523, 0x3f4044);
    fill(2371, 2435, 0x777b80);
    fill(2716, 3506, 0x777b80);
    fill(7984, p.count, 0x1b1c20);
  } else if (slot === "Interior.002") {
    fill(0, p.count, 0x25262b);
    fill(1874, 4119, 0x746e69); // sun visors
    fill(9594, 10906, 0x5f2429); // door inserts
    fill(10906, 14878, 0x6b2227); // front backrests
    fill(14878, 19004, 0x511c23); // rear bench
    fill(30966, 31494, 0x6c6862); // latch levers
    fill(19004, 23824, 0x6b2227); // seat cushions and shoulders
    // Preserve the modeled bolsters around the ribbed cloth inserts.
    tint.setHex(0x373237);
    for (let i = 10906; i < 23824; i++) {
      if (i >= 14878 && i < 19004) continue;
      const x = Math.abs(p.getX(i) + .029);
      if (Math.abs(x - .356) < .132) rgb.setXYZ(i, tint.r, tint.g, tint.b);
    }
  } else {
    fill(0, p.count, 0x1b1c20);
    fill(5121, 9661, 0x39292e); // headrests
    fill(16733, 21273, 0x39292e);
    fill(29793, 32960, 0x595755); // headliner
    fill(25009, 27165, 0x2d292d); // armrests
    fill(44285, 46585, 0x353537); // center stack
    fill(55619, 58493, 0x2c2b2f); // padded dash
  }
  return rgb;
}

// Share position, UV, normal and index buffers. Only the additional RGB bytes
// belong to this variant. Keep its lifetime tied to the source, never a driver.
export function applyAe86Details(mesh: Mesh, slot: Surface, material: Material) {
  if (!(material instanceof MeshStandardMaterial)) return;
  const source: BufferGeometry = mesh.geometry;
  let variant = variants.get(source);
  if (!variant) {
    const geometry = new BufferGeometry();
    geometry.setIndex(source.index);
    for (const [name, attribute] of Object.entries(source.attributes)) geometry.setAttribute(name, attribute);
    geometry.setAttribute("color", detailColors(source, slot));
    variants.set(source, geometry);
    function release() {
      variants.delete(source);
      source.removeEventListener("dispose", release);
      geometry.dispose();
    }
    source.addEventListener("dispose", release);
    variant = geometry;
  }
  mesh.geometry = variant;
  material.vertexColors = true;
  material.color.setHex(0xffffff);
}
