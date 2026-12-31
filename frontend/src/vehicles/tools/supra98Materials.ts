import {
  DataTexture, LinearFilter, LinearMipmapLinearFilter, RepeatWrapping, SRGBColorSpace,
  type MeshStandardMaterial,
} from "three";

export type SupraTexture = "rubber" | "rim" | "cabin";
type Maps = { map: DataTexture; normalMap: DataTexture };
const cache = new Map<SupraTexture, Maps>();

// Original, unbranded relief artwork. Bake once on first use, including a
// matched tangent normal for each color texel. All four wheels share each pair.
function ring(r: number, radius: number, width: number) {
  return Math.max(0, 1 - Math.abs(r - radius) / width);
}

function bake(role: SupraTexture): Maps {
  const cabin = role === "cabin";
  const size = cabin ? 64 : 256;
  const color = new Uint8ClampedArray(size * size * 4);
  const height = new Float32Array(size * size);
  // Discard the scratch height field as soon as its normal map is ready.
  for (let i = 0; i < height.length; i++) {
    const x = i % size, y = Math.floor(i / size);
    const grain = (Math.imul((i ^ (i << 7)) + 31, 0x52dce729) >>> 24) / 255 - .5;
    let value: number;
    if (cabin) {
      // Fine cross-grain and leather pores. Seat holes are masked separately.
      const pore = Math.max(0, Math.abs(grain) * 8 - 3);
      const crease = Math.sin((x + y * 2) * Math.PI / 4);
      height[i] = -.11 * pore + .10 * grain + .028 * crease;
      value = 229 + 15 * grain + 5 * crease - 29 * pore;
    } else {
      // Face of the archive wheel at 2 mm per texel, in model space.
      const dx = (x + .5 - 128) * 2, dy = (y + .5 - 128) * 2;
      const r = Math.sqrt(dx*dx + dy*dy);

      if (role === "rim") {
        const cut = ring(r, 178, 3) + ring(r, 62, 2) + ring(r, 30, 2);
        const lip = ring(r, 189, 6) + ring(r, 53, 4);
        const brushed = Math.sin(r * 1.65 + .4 * grain);
        height[i] = .13 * lip - .19 * cut + .016 * brushed + .012 * grain;
        value = 218 + 28 * lip - 64 * cut + 8 * brushed + 6 * grain;
      } else {
        const a = r > 213 && r < 245 ? Math.atan2(dy, dx) : 0;
        const shoulder = r > 234 && r < 245 && Math.cos(a * 144 + .29 * r) > 0;
        const blocks = r > 213 && r < 228 && Math.cos(a * 8) > .52 && Math.cos(a * 88 - .22 * r) > -.24;
        const bead = ring(r, 201, 3) + ring(r, 208, 2) + ring(r, 232, 2);
        height[i] = .33 * bead + (blocks ? .24 : 0) - (shoulder ? .28 : 0) + .06 * grain;
        value = 184 + 27 * bead + (blocks ? 47 : 0) - (shoulder ? 47 : 0) + 13 * grain;
      }
    }
    const offset = i * 4;
    color[offset] = color[offset + 1] = color[offset + 2] = value;
    color[offset + 3] = 255;
  }
  const normals = new Uint8ClampedArray(color.length);
  const at = (x: number, y: number) => height[(y & (size - 1)) * size + (x & (size - 1))];
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const u = at(x - 1, y) - at(x + 1, y), v = at(x, y - 1) - at(x, y + 1);
    const k = 127 / Math.sqrt(1 + u*u + v*v), i = (y * size + x) * 4;
    normals[i] = 128 + u * k;
    normals[i+1] = 128 + v * k;
    normals[i+2] = 128 + k;
    normals[i+3] = 255;
  }
  function texture(bytes: Uint8ClampedArray, kind: string) {
    const tile = new DataTexture(new Uint8Array(bytes.buffer), size, size);
    tile.name = "A80 " + role + " " + kind;
    tile.wrapS = tile.wrapT = RepeatWrapping;
    tile.magFilter = LinearFilter;
    tile.minFilter = LinearMipmapLinearFilter;
    tile.generateMipmaps = true;
    tile.needsUpdate = true;
    return tile;
  }
  const map = texture(color, "albedo");
  map.colorSpace = SRGBColorSpace;
  return { map, normalMap: texture(normals, "relief") };
}

export function fitSupra98Texture(m: MeshStandardMaterial, role: SupraTexture) {
  let pair = cache.get(role);
  if (!pair) cache.set(role, pair = bake(role));
  m.map = pair.map;
  m.normalMap = pair.normalMap;
  m.normalScale.setScalar(role === "cabin" ? .36 : role === "rim" ? .52 : .83);
}
