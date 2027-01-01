import { BufferAttribute, BufferGeometry, MathUtils } from "three";
import { carveChannels } from "./regionalRivers.ts";
import { coastHeight } from "./regionalRelief.ts";
import { isBajaGround } from "./bayColors.ts";
import { strandShoreBounds, strandShoreDistance } from "../worldBuilder/roads/strandShore.ts";

type Layer = { layer: number; geometry: BufferGeometry; reliefGround?: boolean };

// A shared, nonuniform lattice keeps the near and distant faces watertight.
// The caller snaps both coordinates to 64 m, a multiple of every interval.
function axis(center: number, distant: boolean, skyline: boolean) {
  const half = [];
  for (let r = 0; r < (distant ? 2048 : 160); ) {
    r += r < 320 ? 8 : r < 512 ? 16 : r < 1024 ? 32 : 64;
    half.push(r);
  }
  // Four outer rings reach the opposite shore at low detail from the bridge.
  if (distant && skyline) half.push(2304,2560,2816,3072);
  return [...half.map(r => center - r).reverse(), center, ...half.map(r => center + r)];
}

function cell(axis: number[], value: number) {
  let left = 0, right = axis.length - 1;
  while (right - left > 1) {
    const mid = (left + right) >>> 1;
    if (axis[mid] <= value) left = mid;
    else right = mid;
  }
  return left;
}

// Reject a rectangle only if all four corners are outside this triangle edge.
function outside(ax: number, az: number, bx: number, bz: number, sign: number,
                 x0: number, z0: number, x1: number, z1: number) {
  const nx = (az - bz) * sign, nz = (bx - ax) * sign;
  return nx * ((nx < 0 ? x0 : x1) - ax) + nz * ((nz < 0 ? z0 : z1) - az) < -1e-6;
}

// An authored triangle can pass completely between grid points. Cap all
// four corners of every touched cell, so interpolation also clears its
// interior. Track ground independently from roads, including stacked decks.
function constrain({ layer, geometry, reliefGround }: Layer, xs: number[], zs: number[],
                   caps: Float32Array, anchors: Float32Array) {
  // The station builder tags only its solid earthwork. An untagged
  // landscape, painted panel or raised platform must not lift the survey.
  const ground = reliefGround || layer === 1 || isBajaGround(layer);
  if (!ground && layer !== 2) return;
  const p = geometry.getAttribute("position");
  if (!p) return;
  const index = geometry.getIndex()?.array;
  const count = index?.length ?? p.count, n = xs.length;
  for (let i = 0; i + 2 < count; i += 3) {
    const a = index ? index[i] : i, b = index ? index[i + 1] : i + 1, c = index ? index[i + 2] : i + 2;
    const ax = p.getX(a), bx = p.getX(b), cx = p.getX(c);
    const az = p.getZ(a), bz = p.getZ(b), cz = p.getZ(c);
    const xmin = Math.min(ax, bx, cx), xmax = Math.max(ax, bx, cx);
    const zmin = Math.min(az, bz, cz), zmax = Math.max(az, bz, cz);
    if (xmax < xs[0] || xmin > xs[n - 1] || zmax < zs[0] || zmin > zs[n - 1]) continue;
    const col0 = cell(xs, xmin), col1 = cell(xs, xmax);
    const row0 = cell(zs, zmin), row1 = cell(zs, zmax);
    const area = (bx - ax) * (cz - az) - (bz - az) * (cx - ax);
    const sign = Math.sign(area);
    const limit = Math.min(p.getY(a), p.getY(b), p.getY(c)) - 0.12;
    if (!Number.isFinite(limit + area)) continue;
    for (let row = row0; row <= row1; row++) {
      const z0 = zs[row], z1 = zs[row + 1];
      for (let col = col0; col <= col1; col++) {
        const x0 = xs[col], x1 = xs[col + 1];
        if (outside(ax, az, bx, bz, sign, x0, z0, x1, z1) ||
            outside(bx, bz, cx, cz, sign, x0, z0, x1, z1) ||
            outside(cx, cz, ax, az, sign, x0, z0, x1, z1)) continue;
        const base = row * n + col;
        for (let k = 0; k < 4; k++) {
          const j = base + (k & 1) + (k >> 1) * n;
          if (limit < caps[j]) caps[j] = limit;
          if (ground && limit < anchors[j]) anchors[j] = limit;
        }
      }
    }
  }
}

// Pull the surrounding relief toward the measured rim over 64 m. In the
// bay, shorten the blend to 24 m and preserve the bed beneath bridge spans.
function blend(xs: number[], zs: number[], heights: Float32Array, caps: Float32Array,
               anchors: Float32Array) {
  const n = xs.length, sums = new Float32Array(n * n), weights = new Float32Array(n * n);
  const influence = new Float32Array(n * n);
  for (let i = 0; i < anchors.length; i++) {
    if (anchors[i] === Infinity) continue;
    const row = Math.floor(i / n), col = i % n;
    for (let r = Math.max(0, row - 7); r <= Math.min(n - 1, row + 7); r++) {
      const dz = zs[row] - zs[r];
      for (let c = Math.max(0, col - 7); c <= Math.min(n - 1, col + 7); c++) {
        const j = r * n + c;
        if (anchors[j] !== Infinity) continue;
        const dx = xs[col] - xs[c], d2 = dx * dx + dz * dz;
        const wet = heights[j] < 0;
        if (wet && caps[j] !== Infinity) continue;
        const t = 1 - d2 / (wet ? 24 * 24 : 64 * 64);
        if (t <= 0) continue;
        const w = t * t / d2;
        sums[j] += anchors[i] * w;
        weights[j] += w;
        influence[j] = Math.max(influence[j], t * t);
      }
    }
  }
  for (let i = 0; i < heights.length; i++) {
    let y = heights[i];
    if (anchors[i] !== Infinity) y = anchors[i];
    else if (weights[i]) y += (sums[i] / weights[i] - y) * influence[i];
    heights[i] = Math.min(y, caps[i]);
  }
}

function surface(layer: number, points: Float32Array, indices: Uint16Array) {
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(points, 3));
  geometry.setIndex(new BufferAttribute(indices, 1));
  if (layer === 6) {
    const up = new Float32Array(points.length);
    for (let j = 1; j < up.length; j += 3) up[j] = 1;
    geometry.setAttribute("normal", new BufferAttribute(up, 3));
  } else geometry.computeVertexNormals();
  geometry.computeBoundingSphere();
  return { layer, geometry };
}

// Match the slope at the waterline so the triangle between wet and dry
// vertices meets the mapped bank. Farther inland, recover the survey.
function strandBankHeight(distance: number, surveyHeight: number) {
  if (distance >= 0) return -Math.min(3, distance * .065);
  const inland = -distance;
  const ground = Math.max(1.6, surveyHeight);
  const beach = Math.min(ground, inland * .065);
  return MathUtils.lerp(beach, ground, MathUtils.smoothstep(inland, 12, 88));
}

/** Visual infill only. Inputs are borrowed and never mutated. The caller owns the returned geometry. */
export function buildBackdrop(x: number, z: number, sectors: Iterable<Layer[]>, distant: boolean, skyline = false,
    lower?: (x:number,y:number,z:number)=>number): Layer[] {
  const xs = axis(x, distant, skyline), zs = axis(z, distant, skyline), n = xs.length;
  const heights = new Float32Array(n * n);
  const caps = new Float32Array(n * n).fill(Infinity);
  const anchors = new Float32Array(n * n).fill(Infinity);
  for (const sector of sectors) {
    for (const layer of sector) constrain(layer, xs, zs, caps, anchors);
  }
  const marine = new Uint8Array(n * n);
  let shorelineTint: Float32Array | undefined;
  const bounds = strandShoreBounds;
  for (let i = 0; i < heights.length; i++) {
    const east = xs[i % n], south = zs[Math.floor(i / n)];
    let y = coastHeight(east, south);
    // The highway uses its installed survey grade. Fit only the visible
    // bank and bed to the mapped Pacific, bay, lagoons and pond boundaries.
    // The survey includes North Island and the water beneath the bridge.
    const rim = Math.min(east - bounds.west, bounds.east - east, south - bounds.north, bounds.south - south);
    if (rim > 0) {
      const d = strandShoreDistance(east, south);
      if (d !== null) {
        const blend = MathUtils.smoothstep(rim, 0, 200);
        y = MathUtils.lerp(y, strandBankHeight(d, y), blend);
        // In the water band, use the coastal tint at shallow depths
        // and the existing regional color offshore and outside the mask.
        if (Math.abs(d) < 72) {
          shorelineTint ??= new Float32Array(n * n);
          const near = 1 - Math.abs(d) / 72;
          shorelineTint[i] = blend * near * near;
        }
      }
    }
    heights[i] = y;
    if (heights[i] < 0) marine[i] = 1;
  }
  blend(xs, zs, heights, caps, anchors);
  // The road mesh can extend beyond the last signed terrain patch. Apply
  // the same rounded cuts to visual infill there. Keep measured anchors,
  // water and the conservative triangle caps established above.
  if(lower)for(let i=0;i<heights.length;i++){
    if(anchors[i]!==Infinity || marine[i])continue;
    const y=heights[i];
    heights[i]=Math.min(y,lower(xs[i%n],y,zs[Math.floor(i/n)]));
  }
  const rivers = carveChannels(xs, zs, heights, caps, anchors, marine);

  const points = new Float32Array(n * n * 3);
  // The largest lattice has 177² vertices, so 16-bit indices suffice.
  const land = new Uint16Array((n - 1) * (n - 1) * 6);
  let sea: Uint16Array | undefined;
  let dryCount = 0, wetCount = 0;
  for (let i = 0; i < heights.length; i++) {
    const row = Math.floor(i / n), col = i % n;
    points[i * 3] = xs[col];
    points[i * 3 + 1] = heights[i];
    points[i * 3 + 2] = zs[row];
    if (!row || !col) continue;
    const a = i - n - 1, b = i - 1, c = i - n;
    land[dryCount++] = a; land[dryCount++] = b; land[dryCount++] = c;
    land[dryCount++] = c; land[dryCount++] = b; land[dryCount++] = i;
    if (rivers && [a,b,c,i].some(k=>Number.isFinite(rivers[k]))) {
      const corners = [a,b,c,i];
      // Fade each bank below ground. Omit the entire water face at roads,
      // occupied banks and cuts, including corners between sample points.
      if (xs[col]-xs[col-1] <= 32 && zs[row]-zs[row-1] <= 32 &&
          corners.every(k=>anchors[k] === Infinity && caps[k] > Math.max(0, heights[k])+2)) {
        sea ??= new Uint16Array(land.length);
        sea[wetCount++] = a; sea[wetCount++] = b; sea[wetCount++] = c;
        sea[wetCount++] = c; sea[wetCount++] = b; sea[wetCount++] = i;
      }
      continue;
    }
    // Land hides the dry portion of a shoreline cell. Never flood a low
    // road, a sunken ground patch, or a cut below sea level on dry land.
    if ((marine[a] || marine[b] || marine[c] || marine[i]) &&
        Math.min(caps[a], caps[b], caps[c], caps[i]) > 0 &&
        Math.min(heights[a], heights[b], heights[c], heights[i]) < 0) {
      sea ??= new Uint16Array(land.length);
      sea[wetCount++] = a; sea[wetCount++] = b; sea[wetCount++] = c;
      sea[wetCount++] = c; sea[wetCount++] = b; sea[wetCount++] = i;
    }
  }
  const result = [surface(5, points, land)];
  if (sea) {
    const water = points.slice();
    for (let k = 0; k < heights.length; k++) {
      water[3*k+1] = rivers && Number.isFinite(rivers[k]) ? rivers[k] : 0;
    }
    const seaLayer = surface(6, water, sea.subarray(0, wetCount));
    if (shorelineTint) {
      const colors = new Float32Array(water.length);
      for (let k = 0; k < shorelineTint.length; k++) {
        const t = shorelineTint[k];
        colors[3*k] = 1 + .53*t;
        colors[3*k+1] = 1 + .31*t;
        colors[3*k+2] = 1 + .10*t;
      }
      seaLayer.geometry.setAttribute("color", new BufferAttribute(colors, 3));
    }
    result.push(seaLayer);
  }
  return result;
}

// Interpolate the exact two triangles rendered in a relief cell. Avoid
// indexing 60,000 faces on every camera move to ground a handful of lots.
export function reliefSampler(geometry: BufferGeometry) {
  const p = geometry.getAttribute("position"), n = Math.sqrt(p.count);
  const xs = Array.from({length:n},(_,i)=>p.getX(i));
  const zs = Array.from({length:n},(_,i)=>p.getZ(i*n));
  return (x:number,z:number) => {
    if (x<xs[0] || z<zs[0] || x>xs[n-1] || z>zs[n-1]) return NaN;
    const i=cell(xs,x), j=cell(zs,z), a=i+j*n;
    const u=(x-xs[i])/(xs[i+1]-xs[i]), v=(z-zs[j])/(zs[j+1]-zs[j]);
    return u+v <= 1 ? (1-u-v)*p.getY(a)+u*p.getY(a+1)+v*p.getY(a+n)
      : (u+v-1)*p.getY(a+n+1)+(1-u)*p.getY(a+n)+(1-v)*p.getY(a+1);
  };
}
