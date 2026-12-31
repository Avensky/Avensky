import { BufferGeometry, DoubleSide, MathUtils, Ray, Vector3 } from "three";
import { MeshBVH } from "three-mesh-bvh";

import { fitTiedLocs } from "./tiedLocsContact.ts";

const { lerp, smoothstep } = MathUtils;

// Bind-space origins inside the two crania, in metres. +Z faces forward.
// The radius in each direction comes from the actor's own skin triangles.
const rook = new Vector3(-.0016, 1.682, .053);
const vesper = new Vector3(0, 1.575, .016);

function sampleScalp(head: BufferGeometry, origin: Vector3) {
  // An independent index lets the BVH reorder triangles without touching the actor.
  const surface = new BufferGeometry();
  surface.setAttribute("position", head.getAttribute("position"));
  surface.setIndex(head.index!.clone());
  const tree = new MeshBVH(surface);
  const ray = new Ray(origin);
  const steps = 64, angle = Math.PI / steps;
  const radii = new Float32Array((steps + 1) * steps * 2);
  // Sample each occupied direction once across all cuts. The ~4 mm spacing
  // also smooths tiny skin facets without replacing the head with an ellipsoid.
  function radius(u: number, v: number) {
    const i = v * steps * 2 + u % (steps * 2);
    if (!radii[i]) {
      ray.direction.setFromSphericalCoords(1, v * angle, u * angle);
      const distance = tree.raycastFirst(ray, DoubleSide)?.distance ?? 0;
      radii[i] = distance > .05 && distance < .125 ? distance : -1;
    }
    return radii[i];
  }
  function scalp(p: Vector3) {
    const u = Math.atan2(p.x, p.z) / angle + steps * 2;
    const v = Math.acos(MathUtils.clamp(p.y, -1, 1)) / angle;
    const x = Math.floor(u), y = Math.min(steps - 1, Math.floor(v));
    const a = radius(x, y), b = radius(x + 1, y), c = radius(x, y + 1), d = radius(x + 1, y + 1);
    if (Math.min(a, b, c, d) < 0) return 0;
    return MathUtils.lerp(MathUtils.lerp(a, b, u - x), MathUtils.lerp(c, d, u - x), v - y);
  }

  // A radial ray finds the skull behind the ear. Cast inward from each side
  // instead, keeping the outermost surface for both the helix and the cheek.
  const sides = new Map<number, number>();
  const lateral = new Ray();
  function width(sign: number, y: number, z: number) {
    const key = (sign * 128 + y) * 128 + z;
    let value = sides.get(key);
    if (value === undefined) {
      lateral.origin.set(origin.x + sign * .14, origin.y + y * .002, origin.z + z * .002);
      lateral.direction.set(-sign, 0, 0);
      const hit = tree.raycastFirst(lateral, DoubleSide, 0, .105);
      value = hit ? .14 - hit.distance : 0;
      sides.set(key, value);
    }
    return value;
  }
  // Smoothly extend the ear profile under long triangles. The outer
  // envelope falls away toward the face so sideburns can still sit flush.
  const rim = new Map<number, number>();
  function padded(sign: number, y: number, z: number) {
    if (z > 7 || y > 8 || y < -33 || z < -23) return width(sign, y, z);
    const key = (sign * 128 + y) * 128 + z;
    let value = rim.get(key);
    if (value === undefined) {
      value = width(sign, y, z);
      for (let dy = -6; dy <= 6; dy += 2) {
        for (let dz = -6; dz <= 6; dz += 2) {
          const falloff = .00012 * (dy * dy + dz * dz);
          value = Math.max(value, width(sign, y + dy, z + dz) - falloff);
        }
      }
      rim.set(key, value);
    }
    return value;
  }
  function side(p: Vector3, rearLimit: number) {
    const sign = Math.sign(p.x), y = p.y / .002, z = Math.max(p.z, rearLimit) / .002;
    const j = Math.floor(y), k = Math.floor(z);
    return lerp(
      lerp(padded(sign, j, k), padded(sign, j + 1, k), y - j),
      lerp(padded(sign, j, k + 1), padded(sign, j + 1, k + 1), y - j), z - k);
  }
  // Horizontal slices follow the nape without pulling the tips upward.
  // Use the last complete slice where the face primitive ends at the neck.
  const slices = new Map<number, number>();
  const horizontal = new Ray();
  function section(j: number, k: number) {
    const key = 256 * j + k;
    let distance = slices.get(key);
    if (distance === undefined) {
      const theta = k * angle;
      horizontal.direction.set(-Math.sin(theta), 0, Math.cos(theta));
      horizontal.origin.copy(origin).addScaledVector(horizontal.direction, -.14);
      horizontal.origin.y += j * .002;
      const hit = tree.raycastFirst(horizontal, DoubleSide, 0, .105);
      distance = hit ? .14 - hit.distance : 0;
      slices.set(key, distance);
    }
    return distance;
  }
  function neckline(p: Vector3) {
    const row = Math.max(p.y / .002, origin === vesper ? -25 : -60);
    const col = Math.atan2(p.x, -p.z) / angle;
    const j = Math.floor(row), k = Math.floor(col);
    const a = section(j, k), b = section(j, k + 1), c = section(j + 1, k), d = section(j + 1, k + 1);
    if (!a || !b || !c || !d) return 0;
    const radius = lerp(lerp(a, b, col - k), lerp(c, d, col - k), row - j);
    // Vesper's neck continues on the torso mesh, tapering another 9 mm
    // below the last complete ring of the face. Rook has a continuous neck.
    return origin === vesper ? radius - .009 * smoothstep(-p.y, .050, .082) : radius;
  }
  // Interpolate the skull between the cheek and the groove behind the ear.
  // A ray through the middle of that interval would measure the outer rim.
  function templeWidth(p: Vector3) {
    const sign = Math.sign(p.x), row = Math.max(p.y / .002, -25), j = Math.floor(row);
    const at = (k: number) => lerp(width(sign, j, k), width(sign, j + 1, k), row - j);
    const z = p.z / .002, k = Math.floor(z);
    const surface = lerp(at(k), at(k + 1), z - k);
    if (z < -14 || z > 6) return surface;
    const skull = lerp(at(-14), at(6), (z + 14) / 20);
    // Above the helix the actual temple bulges slightly past that chord.
    const top = origin === vesper ? -.004 : .002;
    return lerp(skull, surface, smoothstep(p.y, top - .005, top));
  }
  return { scalp, side, neckline, templeWidth };
}

function fitStrands(style: string, material: string, source: BufferGeometry, origin: Vector3,
  sample: ReturnType<typeof sampleScalp>, transfer: boolean) {
  const position = source.getAttribute("position");
  const backing = /under[ _]strands/i.test(material);
  const inner = /inner[ _]crown/i.test(material);
  const tied = /Cut_(02|03|13)$/.test(style);
  const swept = style.endsWith("_01"), broken = style.endsWith("_10");
  // Only loose, long lengths pass over the ear. A long tail tied up at
  // the back still has a short, swept-up base on the sides.
  const tuck = !transfer && !/Cut_(08|14|18)$/.test(style);
  const flipped = style.endsWith("_04");
  const shag = /Cut_(01|04|15)$/.test(style);
  const rearRim = backing && /^[RV]Cut_(10|17|19|20)$/.test(style);
  const close = tied || broken || style.endsWith("_05");
  const clearance = backing ? .0008 : inner ? .00135 : tied ? .0023 : .0018;
  // Long faces can span the ear rim even when both ends clear it.
  // Mia's cards run back another 15 mm before the next row of vertices.
  const longSpan = style === "Rook_Mia";
  const earMargin = style.endsWith("_14") ? .0054 : transfer ? .004 : .0036;
  const clearEar = /^RCut_(04|10|17|19|20)$/.test(style);
  const pony = style === "RCut_19";
  const p = new Vector3(), moved = position.clone();
  for (let i = 0; i < position.count; i++) {
    p.fromBufferAttribute(position, i).sub(origin);
    // Long strand transfers already fit at the roots and ends. Limit them to
    // a small region around the ear and preserve their outer silhouette.
    if (transfer && (p.y <= -.076 || p.y >= .037 || p.z <= -.052 || p.z >= .06)) continue;
    const rear = smoothstep(-p.z, .025, .068);
    const lower = -.012 - (broken ? .104 : .058) * rear;
    // Carry Swept Layers' continuous under-strands down into the fold,
    // through the thin area just above the ear and along the upper nape.
    // Re-measure after extending the rim so it still fits the skin.
    if (swept && backing) {
      const side = 1 - smoothstep(p.z, .024, .054);
      const drop = origin === vesper ? .023 : .017;
      p.y -= lerp(.008, drop, side) * (1 - smoothstep(p.y, .021, .077));
    }
    if (rearRim) {
      if (style.endsWith("_19")) {
        const corner = smoothstep(p.z, .044, .056) * (1 - smoothstep(p.z, .062, .076));
        p.y -= .006 * corner * (1 - smoothstep(p.y, .037, .066));
      }
      const low = 1 - smoothstep(p.y, .013, .065);
      p.y -= (origin === vesper ? .038 : .033) * low * smoothstep(-p.z, .001, .021) * (1 - smoothstep(-p.z, .040, .069));
    }
    const r = p.length();
    if (r < .04 || r > (flipped ? .21 : .16) || p.y < (broken || swept ? -.13 : -.104)) continue;
    const range = 1 - smoothstep(r, .129, .16);
    const region = range * smoothstep(p.y, lower - .014, lower + .016);
    if (!transfer && region) {
      p.normalize();
      const skin = sample.scalp(p);
      if (skin) {
        const gap = r - skin;
        const front = smoothstep(p.z, .3, .85);
        // Keep the solid foundation under the textured locks. Compress only
        // the air between the raised crown cards and their roots.
        const crown = swept && backing ? .008 * smoothstep(p.y, .31, .89) : 0;
        const excess = gap - clearance - crown;
        // Increase compression gradually toward the fringe and the loose
        // nape. Bound the travel so outer layers keep their shape and order.
        const cap = (tied ? .009 : .014) + .008 * front + (broken ? .009 * rear : 0);
        const strength = (close ? .67 : .51) + .12 * front;
        const shift = excess < 0 ? Math.min(.016, -excess * (backing || inner ? .985 : .96))
          : backing ? -.95 * excess : -cap * Math.tanh(strength * excess / cap);
        let radius = r + shift * region * smoothstep(gap, -.026, -.012);
        if (swept && !backing && p.y > .48) {
          // Keep strand order across the part while closing the air gaps
          // visible from the side. Blend out before reaching the fringe.
          const layer = .009 + .0018 * Math.tanh((radius - skin - .009) / .012);
          radius = lerp(radius, skin + layer, smoothstep(p.y, .48, .83));
        }
        p.multiplyScalar(radius);
      } else p.multiplyScalar(r);
    }
    // Pull free bangs closer below the brow without projecting them onto
    // the nose. Fade to zero before the long ends and the neck.
    if (!transfer && !backing && !inner && p.z > .085 && p.y < .004) {
      p.z -= .017 * (1 - region) * smoothstep(p.z, .085, .121) * smoothstep(p.y, -.097, -.033);
    }
    const x = Math.abs(p.x);
    if (shag && p.y < -.012) {
      // Shorten the lowest tufts around the lobe. Leave the fringe and
      // the longer tips at the back at their original lengths.
      const lobe = smoothstep(x, .037, .056)
        * smoothstep(p.z, -.053, -.023) * (1 - smoothstep(p.z, .005, .046));
      p.y += lobe * (-.012 - p.y) * (flipped ? .73 : .52);
    }
    // Flipped Center Part has wide outward curls beside the ear.
    const side = smoothstep(x, .036, .049) * (flipped ? 1 : 1 - smoothstep(x, .092, .12));
    const temple = side
      * smoothstep(p.y, -.076, -.055) * (1 - smoothstep(p.y, .013, .037))
      * smoothstep(p.z, -.052, longSpan ? -.037 : -.03) * (1 - smoothstep(p.z, .035, .06));
    if (tuck) {
      // Guide the sides back into the fold, keeping the sideburn in front.
      const fold = temple * (1 - smoothstep(p.z, -.004, .012));
      const ends = smoothstep(-p.y, .025, .067) * smoothstep(p.z, -.060, -.030)
        * (1 - smoothstep(p.z, 0, .021)) * side * (1 - smoothstep(-p.y, .078, .101));
      p.z -= .008 * fold + (rearRim ? 0 : .018) * ends;
      p.y += ((swept && backing) || rearRim ? 0 : .005) * fold * smoothstep(p.y, -.025, -.006);
      const contact = temple * smoothstep(p.z, -.048, -.029);
      if (contact) {
        const width = sample.templeWidth(p);
        if (width) {
          const offset = width + (backing ? .0006 : .0014);
          p.x += Math.sign(p.x) * contact * (offset - x) * (flipped ? .99 : .95);
        }
      }
      const nape = smoothstep(-p.z, .027, .046) * smoothstep(-p.y, -.022, .015)
        * (1 - (swept ? smoothstep(-p.y, .115, .13) : smoothstep(-p.y, .078, .105)))
        * (1 - smoothstep(-p.z, .098, .125));
      if (nape) {
        const skin = sample.neckline(p);
        if (skin) {
          const radius = Math.hypot(p.x, p.z);
          const excess = radius - skin - (backing ? .0008 : .0017);
          const shift = MathUtils.clamp(excess * (excess > 0 && !swept ? .88 : .98), -.012, swept ? .038 : .028);
          const scale = 1 - nape * shift / radius;
          p.x *= scale;
          p.z *= scale;
        }
      }
    } else if (temple && !backing) {
      const skin = sample.side(p, longSpan ? -.022 : -.052);
      if (skin) {
        const sideburn = smoothstep(p.z, .003, .012) * smoothstep(p.y, -.063, -.039);
        const margin = lerp(earMargin, .0013, sideburn);
        const depth = x - skin - margin;
        const squeeze = transfer ? 0 : lerp(.46, close ? .9 : .72, sideburn);
        const travel = depth < 0 ? -.97 * depth : -squeeze * depth;
        p.x += Math.sign(p.x) * temple * travel;
      }
    }
    // The Vesper face primitive stops above the neck. Tuck the loose
    // Broken Side Part ends toward the neckline below its last skin row.
    if (broken && !backing) {
      p.z += .019 * smoothstep(-p.y, .078, .105) * smoothstep(-p.z, .066, .097);
    }
    if (clearEar) {
      // Keep the front of the sideburn out of the hollow of the ear.
      const temple = smoothstep(Math.abs(p.x), .044, .060) * (1 - smoothstep(p.y, -.009, .015))
        * smoothstep(p.y, -.062, -.039);
      const rim = temple * smoothstep(p.z, -.019, -.006);
      const fold = temple * smoothstep(p.z, -.032, -.019) * (1 - smoothstep(p.z, -.01, .003));
      p.y += rim * .003 * (1 - smoothstep(p.z, .008, .028));
      p.x -= Math.sign(p.x) * (fold * .004 + rim * .0016 * (1 - smoothstep(p.z, .002, .013)));
      p.z += rim * Math.max(.017 - p.z, 0) * .94;
    }
    if (pony && !backing && p.z < -.04 && p.z > -.111 && p.y < .065) {
      // Settle the rear roots against the actual skull and neck slices.
      // Fade out before the free tail and keep its hanging center intact.
      const contact = smoothstep(-p.z, .04, .066) * (1 - smoothstep(-p.z, .098, .111))
        * (1 - smoothstep(p.y, .029, .065))
        * Math.max(smoothstep(Math.abs(p.x), .022, .032), smoothstep(p.y, -.035, -.006));
      const skin = contact && sample.neckline(p);
      if (skin) {
        const distance = Math.hypot(p.x, p.z);
        const shift = MathUtils.clamp(distance - skin - .002, 0, .016) * contact * .92;
        p.x *= 1 - shift / distance;
        p.z *= 1 - shift / distance;
      }
    }
    p.add(origin);
    moved.setXYZ(i, p.x, p.y, p.z);
  }
  return moved;
}

const surfaces = new WeakMap<BufferGeometry, ReturnType<typeof sampleScalp>>();
const retained = new WeakMap<BufferGeometry, WeakMap<BufferGeometry, Map<string, BufferGeometry>>>();

/** Fit the scalp, fringe and ear margins once at bind time. Keep the hair's authored shading,
 * UVs, indices and skin weights, including all independently moving lengths. */
export function scalpContactGeometry(style: string, source: BufferGeometry, material: string, head?: BufferGeometry) {
  if (!head?.index || !head.getAttribute("position")) return;
  const transfer = /^Rook_(Bridget|Camille|Mia|Yuki)$/.test(style);
  if (transfer && material === "Mia ponytail tie") return;
  if (!transfer && !/^[RV]Cut_\d{2}$/.test(style)) return;
  const position = source.getAttribute("position");
  if (!position || position.itemSize !== 3) return;
  const key = style + "/" + material;
  const cached = retained.get(source)?.get(head)?.get(key);
  if (cached) return cached;

  const origin = style.startsWith("V") ? vesper : rook;
  let sample = surfaces.get(head);
  if (!sample) {
    sample = sampleScalp(head, origin);
    surfaces.set(head, sample);
  }
  const locs = style.endsWith("Cut_08") ? fitTiedLocs(source, origin, sample.scalp, rook) : undefined;
  // A mismatched export must never place unconverted Rook vertices on Vesper.
  if (style === "VCut_08" && !locs) return;
  const moved = locs ?? fitStrands(style, material, source, origin, sample, transfer);
  const copy = new BufferGeometry();
  copy.name = source.name;
  for (const [name, attr] of Object.entries(source.attributes)) copy.setAttribute(name, attr);
  copy.setAttribute("position", moved);
  copy.setIndex(source.index);
  for (const group of source.groups) copy.addGroup(group.start, group.count, group.materialIndex);
  copy.setDrawRange(source.drawRange.start, source.drawRange.count);
  copy.computeBoundingBox();
  copy.computeBoundingSphere();

  let heads = retained.get(source);
  if (!heads) retained.set(source, heads = new WeakMap());
  const variants = heads.get(head) ?? new Map<string, BufferGeometry>();
  if (!heads.has(head)) {
    heads.set(head, variants);
    const release = () => {
      source.removeEventListener("dispose", release);
      head.removeEventListener("dispose", release);
      heads.delete(head);
      for (const geometry of variants.values()) geometry.dispose();
    };
    source.addEventListener("dispose", release);
    head.addEventListener("dispose", release);
  }
  variants.set(key, copy);
  return copy;
}
