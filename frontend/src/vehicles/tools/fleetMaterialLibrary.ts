import {
  DataTexture, LinearFilter, LinearMipmapLinearFilter, RepeatWrapping,
  MeshBasicMaterial, MeshPhysicalMaterial, MeshStandardMaterial, NormalBlending,
} from "three";

// Versioned, role-specific presets. Bind to an instance-owned material only;
// authored atlases, UV transforms, alpha modes and texture ownership stay intact.
export const FLEET_MATERIAL_LIBRARY_VERSION = 1;
export const FLEET_SURFACES = Object.freeze({
  "bed-liner": Object.freeze({ color: "#363a3d", roughness: .82, metalness: .02 }),
  "tire-rubber": Object.freeze({ color: "#1d2023", roughness: .88, metalness: 0 }),
  "rim-alloy": Object.freeze({ color: "#8996a4", roughness: .32, metalness: .78 }),
  "rim-dark-alloy": Object.freeze({ color: "#353a40", roughness: .30, metalness: .58 }),
  "rim-painted": Object.freeze({ color: "#353a40", roughness: .38, metalness: .48 }),
  "body-gloss": Object.freeze({ color: "#d0d5dc", roughness: .24, metalness: .42 }),
  "body-satin": Object.freeze({ color: "#d0d5dc", roughness: .48, metalness: .25 }),
  "lamp-clear": Object.freeze({ color: "#dae9f1", roughness: .09, metalness: 0 }),
  "cabin-trim": Object.freeze({ color: "#353638", roughness: .66, metalness: 0 }),
  "cabin-leather": Object.freeze({ color: "#232527", roughness: .68, metalness: 0 }),
  "bare-rim": Object.freeze({ color: "#8996a4", roughness: .36, metalness: .78 }),
});
export type FleetSurfaceId = keyof typeof FLEET_SURFACES;

// This applies scalars only. For explicitly selected surfaces the caller
// owns the material clone, chooses transparency and may preserve the color.
export function applyFleetSurface(
  material: MeshBasicMaterial | MeshStandardMaterial,
  id: FleetSurfaceId,
  preserveColor = false,
) {
  const preset = FLEET_SURFACES[id];
  if (!preserveColor) material.color.set(preset.color);
  if (material instanceof MeshStandardMaterial) {
    material.roughness = preset.roughness;
    material.metalness = preset.metalness;
  }
}

// Texture roles are explicit to avoid treating identical bytes as
// interchangeable between e.g. sRGB color and linear normal/roughness maps.
// These original procedural tiles are owned by the process-wide library,
// not by preview instances. Do not mutate or dispose them from a vehicle.
export type FleetRoughnessId = "brushed-alloy" | "rubber-micrograin";
export const FLEET_ROUGHNESS_TILES = Object.freeze({
  "brushed-alloy": Object.freeze({ size: 64, mipmaps: false }),
  "rubber-micrograin": Object.freeze({ size: 128, mipmaps: true }),
});

const tiles = new Map<FleetRoughnessId, DataTexture>();
export function sharedFleetRoughness(id: FleetRoughnessId): DataTexture {
  const cached = tiles.get(id);
  if (cached) return cached;
  const { size, mipmaps } = FLEET_ROUGHNESS_TILES[id];
  const bytes = new Uint8Array(size * size * 4);
  for (let i = 0; i < size * size; i++) {
    // Preserve the existing alloy recipe byte-for-byte. For rubber use a
    // deterministic, non-directional micrograin; tread geometry/UVs remain
    // the responsibility of the interchangeable wheel system.
    const grain = id === "brushed-alloy"
      ? 192 + ((i * 17 + (i >> 6) * 31) % 61)
      : 216 + ((Math.imul(i + 1, 2654435761) >>> 24) % 29);
    bytes.set([255, grain, 255, 255], 4 * i);
  }
  const tile = new DataTexture(bytes, size, size);
  tile.name = "avensky-fleet-v1:" + id;
  tile.wrapS = tile.wrapT = RepeatWrapping;
  tile.magFilter = LinearFilter;
  tile.minFilter = mipmaps ? LinearMipmapLinearFilter : LinearFilter;
  tile.generateMipmaps = mipmaps;
  tile.needsUpdate = true;
  tiles.set(id, tile);
  return tile;
}

// Only for confirmed hard parts. A cutout uses the base map's alpha for
// holes without sorting a whole panel as glass or disabling its depth writes.
export function applyFleetCoverage(material: MeshBasicMaterial | MeshStandardMaterial, mode: "solid" | "cutout") {
  material.transparent = false;
  material.blending = NormalBlending;
  material.opacity = 1;
  material.depthWrite = true;
  material.depthTest = true;
  material.alphaHash = false;
  material.alphaTest = mode === "cutout" && material.map ? .5 : 0;
  material.alphaMap = null;
  if (material instanceof MeshPhysicalMaterial) material.transmission = 0;
}

// One repeatable linear tile for coated cargo surfaces. Pack the two
// grain slopes, pebble tone and longitudinal wear into a single sample.
let liner: DataTexture | undefined;
export function sharedLinerGrain() {
  if (liner) return liner;
  const size = 256, data = new Uint8Array(size * size * 4);
  let seed = 13213;
  function random() {
    seed ^= seed << 13;
    seed ^= seed >>> 17;
    seed ^= seed << 5;
    return (seed >>> 0) / 4294967296;
  }
  const grain = Float32Array.from({length:size*size},random);
  const at = (x:number,y:number) => grain[(x & 255) + (y & 255)*size];
  for (let x=0; x<size; x++) {
    const wear = random() ** 6;
    for (let y=0; y<size; y++) {
      const i = 4*(x+y*size);
      data[i] = 128 + 115*(at(x+1,y)-at(x-1,y));
      data[i+1] = 128 + 115*(at(x,y+1)-at(x,y-1));
      data[i+2] = 255*at(x,y);
      data[i+3] = 255*wear*(.5+.5*at(x,y));
    }
  }
  liner = new DataTexture(data,size,size);
  liner.name = "avensky-fleet-v1:liner-grain";
  liner.wrapS = liner.wrapT = RepeatWrapping;
  liner.magFilter = LinearFilter;
  liner.minFilter = LinearMipmapLinearFilter;
  liner.generateMipmaps = true;
  liner.needsUpdate = true;
  return liner;
}
