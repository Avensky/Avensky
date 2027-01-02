import {
  DataTexture, LinearFilter, LinearMipmapLinearFilter, RepeatWrapping,
  type MeshStandardMaterial,
} from "three";
import { treadOf, type Wheel } from "../../game/heroes/wheelStudio.ts";

type Tread = ReturnType<typeof treadOf>;

// Albedo maps are linear multipliers for this base sRGB rubber color.
export const TIRE_COLOR = 0x313235;

// One tread pitch per tile. Changing the pitch changes the size of the tread
// blocks, never the rolling radius, traction or suspension travel.
const repeats: Record<Tread, number> = {
  street: 60, sport: 54, tour: 66, rain: 54, semi: 42,
  slick: 54, at: 42, mud: 30, snow: 66,
};
const clamp = (v: number) => Math.max(0, Math.min(1, v));
const distance = (v: number) => Math.abs(v - Math.round(v));
function bevel(value: number, width: number, edge: number) {
  const f = clamp((width + edge * .5 - Math.abs(value)) / edge);
  return f * f * (3 - 2 * f);
}

function shoulder(tread: Tread, radius: number, pitch: number) {
  if (tread === "slick") return 0;
  const gap = tread === "mud" ? .195 : tread === "at" ? .14 : tread === "semi" ? .045 : .085;
  const sweep = tread === "sport" || tread === "rain" ? 1.35 : .55;
  const p = pitch + (1 - radius) * sweep;
  const cut = bevel(distance(p), gap, .075);
  // Shallow knife cuts between neighboring shoulder blocks.
  if (tread === "semi" || tread === "mud") return cut;
  return Math.max(cut, .32 * bevel(distance(p + .48), .02, .055));
}

// x spans the contact width from -1 to +1. p advances around the wheel
// in tread pitches. Long water channels, lateral cuts and sipes have
// different depths so they catch light differently, even in one draw.
function channel(tread: Tread, x: number, p: number) {
  if (tread === "slick") return 0;
  const r = Math.abs(x);
  const outer = shoulder(tread, r, p);
  const lane = p + (x < 0 ? .42 : 0);
  let ribs: number, blocks: number;
  switch (tread) {
    case "street":
      ribs = Math.max(bevel(r - .195, .039, .025), bevel(r - .61, .046, .029));
      blocks = r > .61 ? outer : r > .195 ? .72 * bevel(distance(lane + r * .81), .058, .07) :
        .28 * bevel(distance(lane - r), .027, .05) * clamp((r - .055) * 25);
      break;
    case "tour":
      ribs = Math.max(bevel(r - .165, .034, .024), bevel(r - .56, .044, .028));
      blocks = r > .56 ? outer : .58 * bevel(distance(lane + 1.6 * r * r), .05, .07) +
        .24 * bevel(distance(2 * lane - r), .04, .09);
      break;
    case "sport":
      ribs = bevel(r - .35, .042, .03);
      blocks = Math.max(bevel(distance(p + 1.35 * (1 - r)), .1, .085),
        r > .68 ? outer : .34 * bevel(distance(p - .9 * r), .027, .05) * clamp((r - .35) * 16));
      break;
    case "rain":
      ribs = Math.max(bevel(x, .036, .023), bevel(r - .425, .04, .028));
      blocks = r > .75 ? outer : bevel(distance(p + 1.35 * (1 - r) + (.75 - r) ** 2), .13, .095);
      break;
    case "semi":
      ribs = Math.max(bevel(x + .295, .031, .023), bevel(x - .42, .033, .023));
      blocks = outer * clamp((r - .57) * 12);
      break;
    case "at":
    case "mud": {
      const mud = tread === "mud";
      const zig = distance(p + .21) - .25;
      const width = mud ? .102 : .071;
      ribs = Math.max(bevel(r - .58 - zig * .32, width, .042), bevel(x - zig * .35, width * .8, .04));
      blocks = r > .58 + zig * .32 ? outer : bevel(distance(lane - .56 * r), mud ? .18 : .125, .08);
      break;
    }
    case "snow": {
      const sipe = distance(4 * lane + .72 * distance(x * 12));
      ribs = Math.max(bevel(r - .21, .035, .029), bevel(r - .62, .04, .03));
      blocks = Math.max(r > .62 ? outer : bevel(distance(lane - r), .075, .065), .42 * bevel(sipe, .075, .125));
      break;
    }
  }
  return Math.max(ribs, blocks);
}

// The two wall profiles both go from bead to shoulder. Carry the outer
// channels over the rounded lip, above molded bead rings and radial fluting.
function wallHeight(tread: Tread, v: number, pitch: number, depth: number) {
  if (v > .77) return -depth * shoulder(tread, 1 + (1 - v), pitch) * clamp((v - .77) * 6);
  const rings = Math.max(bevel(v - .28, .016, .022), bevel(v - .446, .01, .017),
    bevel(v - .677, .013, .02), bevel(v - .726, .009, .015));
  const flutes = bevel(distance(pitch * 7 - v), .2, .25) * bevel(v - .367, .054, .024);
  const lug = tread === "at" || tread === "mud";
  // Smooth stamped bars on road tires, wider raised lugs on block tires.
  const section = bevel(v - .56, .069, .019) *
    bevel(distance(pitch - (v - .56) * 1.35), lug ? .33 : .05, .06);
  return .86 * rings + .37 * flutes + (lug ? 1.35 : .57) * section;
}

function surface(tread: Tread, wall: boolean) {
  const width = wall ? 40 : 192, height = wall ? 96 : 40;
  const count = width * height, turns = repeats[tread];
  const heights = new Float32Array(count);
  const albedo = new Uint8Array(count * 4), roughness = new Uint8Array(count * 4);
  const normals = new Uint8Array(count * 4);
  // Four millimeters of apparent relief is enough for the road shader.
  // Block tires have a taller shoulder. No collision geometry is displaced.
  const depth = tread === "mud" || tread === "at" ? 6 : 4;
  let seed = 4197;
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const i = y * width + x, u = (x + .5) / width, v = (y + .5) / height;
    const h = wall ? wallHeight(tread, v, u, depth) : -depth * channel(tread, u * 2 - 1, v);
    seed = Math.imul(seed, 1664525) + 1013904223 | 0;
    const grain = seed / 2147483648;
    const groove = clamp(-h / depth);
    heights[i] = h + grain * .07;
    const contact = wall ? clamp((v - .75) * 4) : 1;
    const raised = Math.max(0, h);
    const tint = 166 + 19 * contact + 13 * grain - 138 * groove + 35 * raised;
    const matte = 187 - 11 * contact - 13 * grain + 50 * groove - 18 * raised;
    const offset = i * 4;
    albedo[offset] = albedo[offset + 1] = albedo[offset + 2] = tint;
    roughness[offset] = roughness[offset + 1] = roughness[offset + 2] = matte;
    albedo[offset + 3] = roughness[offset + 3] = normals[offset + 3] = 255;
  }
  // Central differences in millimeters. Wrap only the circumferential axis
  // so lighting is continuous over the UV seam while steering and rolling.
  const dx = width / (2 * (wall ? 2000 / turns : 210));
  const dy = height / (2 * (wall ? 90 : 2000 / turns));
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const i = y * width + x;
    const left = x ? i - 1 : wall ? i + width - 1 : i;
    const right = x < width - 1 ? i + 1 : wall ? i - width + 1 : i;
    const below = y ? i - width : wall ? i : i + count - width;
    const above = y < height - 1 ? i + width : wall ? i : i - count + width;
    const nx = (heights[left] - heights[right]) * dx;
    const ny = (heights[below] - heights[above]) * dy;
    const scale = 127 / Math.sqrt(1 + nx * nx + ny * ny);
    normals[i * 4] = 128 + nx * scale;
    normals[i * 4 + 1] = 128 + ny * scale;
    normals[i * 4 + 2] = 128 + scale;
  }
  function texture(name: string, bytes: Uint8Array) {
    const map = new DataTexture(bytes, width, height);
    map.name = "Rubber " + tread + (wall ? " wall " : " tread ") + name;
    if (wall) { map.wrapS = RepeatWrapping; map.repeat.x = turns; }
    else { map.wrapT = RepeatWrapping; map.repeat.y = turns; }
    map.anisotropy = 4;
    map.minFilter = LinearMipmapLinearFilter;
    map.magFilter = LinearFilter;
    map.generateMipmaps = true;
    map.needsUpdate = true;
    return map;
  }
  return { map: texture("color", albedo), normalMap: texture("normal", normals), roughnessMap: texture("roughness", roughness) };
}

type Surface = ReturnType<typeof surface>;
type Entry = { road: Surface; sidewall: Surface; users: number };
const cache = new Map<Tread, Entry>();
const idleLimit = 3;

export function acquireTireMaps(tread: Tread) {
  const entry = cache.get(tread) ?? { road: surface(tread, false), sidewall: surface(tread, true), users: 0 };
  cache.delete(tread); // Reinsert in order of use.
  entry.users++;
  cache.set(tread, entry);
  let active = true;
  function release() {
    if (!active) return;
    active = false;
    entry.users--;
    if (entry.users || cache.size <= idleLimit) return;
    // Keep a small warm set across garage toggles. Never dispose a texture
    // while any corner, another vehicle or a second viewer still needs it.
    const idle = Array.from(cache).filter(([, item]) => !item.users);
    for (let i = 0; i < idle.length - idleLimit; i++) {
      const [key, item] = idle[i];
      cache.delete(key);
      for (const maps of [item.road, item.sidewall]) {
        maps.map.dispose();
        maps.normalMap.dispose();
        maps.roughnessMap.dispose();
      }
    }
  }
  return { road: entry.road, sidewall: entry.sidewall, release };
}

// Assign before first render. Only the cache owns the immutable textures.
export function applyTireSurface(w: Wheel, road: MeshStandardMaterial, sidewall: MeshStandardMaterial) {
  const maps = acquireTireMaps(treadOf(w));
  for (const material of [road, sidewall]) {
    material.color.setHex(TIRE_COLOR);
    material.metalness = 0;
    material.roughness = 1;
    Object.assign(material, material === road ? maps.road : maps.sidewall);
  }
  return maps.release;
}
