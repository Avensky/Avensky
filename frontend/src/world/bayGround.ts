import type { BufferGeometry } from "three";
import { sections } from "./regionalPavement.ts";

export type Layer = { layer: number; geometry: BufferGeometry };
type Rows = ReturnType<typeof sections>;
export type Band = NonNullable<ReturnType<Rows["get"]>>[number];

// Sampling is driven by immutable streamed sector geometry. Retiring the
// sector retires both sets of sections. Never stitch two levels together.
const cuts = [new WeakMap<BufferGeometry, Rows>(), new WeakMap<BufferGeometry, Rows>()];
export function roadRows(sectors: readonly Layer[][], east: boolean) {
  const rows: Rows = new Map(), cache = cuts[+east];
  for (const group of sectors) for (const piece of group) {
    if (piece.layer !== 2) continue;
    let slice = cache.get(piece.geometry);
    if (!slice) {
      slice = sections([piece], east);
      cache.set(piece.geometry, slice);
    }
    for (const [x, bands] of slice) {
      const prior = rows.get(x);
      rows.set(x, prior ? prior.concat(bands) : bands);
    }
  }
  // North/south sector cuts can run exactly along the middle of the
  // deck. Merge only adjoining edges at the same height, leaving gaps,
  // overlapping approaches and vertical separation intact.
  for (const [row, bands] of rows) {
    if (bands.length < 2) continue;
    const merged:Band[]=[];
    // Remove exact dependency duplicates before joining adjoining edges.
    // A same-height fragment may already be inside a larger joined band.
    const ordered=[...bands].sort((a,b)=>a.lo-b.lo || a.hi-b.hi || a.left-b.left || a.right-b.right);
    for(const [index,b] of ordered.entries()) {
      const prev=ordered[index-1];
      if(prev && prev.lo===b.lo && prev.hi===b.hi && prev.left===b.left &&
          prev.right===b.right && prev.overlap===b.overlap)continue;
      const i=merged.findIndex(a=>!a.overlap && !b.overlap && Math.abs(a.hi-b.lo)<.025 &&
        Math.abs(a.right-b.left)<.12);
      if (i<0) merged.push(b);
      else merged[i]={...merged[i],hi:b.hi,right:b.right,spans:merged[i].spans.concat(b.spans)};
    }
    rows.set(row,merged);
  }
  return rows;
}

// Index the small resident ground patches only. Caps avoid unbounded
// subdivision of a malformed face. Large triangles stay in a side list.
function patches(geometry: BufferGeometry) {
  const p = geometry.getAttribute("position"), index = geometry.getIndex()?.array;
  if (!p || !index) return () => NaN;
  const bins = new Map<number, number[]>(), large: number[] = [];
  const bin = (v: number) => Math.floor(v / 12);
  const key = (x: number, z: number) => x * 65536 + z;
  for (let i = 0; i + 2 < index.length; i += 3) {
    const a = index[i], b = index[i+1], c = index[i+2];
    const x0 = bin(Math.min(p.getX(a),p.getX(b),p.getX(c)));
    const x1 = bin(Math.max(p.getX(a),p.getX(b),p.getX(c)));
    const z0 = bin(Math.min(p.getZ(a),p.getZ(b),p.getZ(c)));
    const z1 = bin(Math.max(p.getZ(a),p.getZ(b),p.getZ(c)));
    if (![x0,x1,z0,z1].every(Number.isSafeInteger)) continue;
    if ((x1 - x0 + 1) * (z1 - z0 + 1) > 64) { large.push(i); continue; }
    for (let u=x0; u<=x1; u++) for (let v=z0; v<=z1; v++) {
      const k = key(u,v);
      let list = bins.get(k);
      if (!list) bins.set(k, list = []);
      list.push(i);
    }
  }
  function sample(list: number[] | undefined, x: number, z: number) {
    if (list) for (const i of list) {
      const a=index![i], b=index![i+1], c=index![i+2];
      const ax=p.getX(a), az=p.getZ(a), bx=p.getX(b)-ax, bz=p.getZ(b)-az;
      const cx=p.getX(c)-ax, cz=p.getZ(c)-az, area=bx*cz-cx*bz;
      if (Math.abs(area)<1e-7) continue;
      const u=((x-ax)*cz-(z-az)*cx)/area, v=((z-az)*bx-(x-ax)*bz)/area;
      if (u>=0 && v>=0 && u+v<=1) return (1-u-v)*p.getY(a)+u*p.getY(b)+v*p.getY(c);
    }
    return NaN;
  }
  return (x: number, z: number) => {
    const y = sample(bins.get(key(bin(x),bin(z))),x,z);
    return Number.isFinite(y) ? y : sample(large,x,z);
  };
}
const sampled = new WeakMap<BufferGeometry, ReturnType<typeof patches>>();
export function groundAt(earth: BufferGeometry[], x: number, z: number, fallback?: (x:number,z:number)=>number) {
  for (const geometry of earth) {
    let sample = sampled.get(geometry);
    if (!sample) sampled.set(geometry, sample = patches(geometry));
    const y = sample(x,z);
    if (Number.isFinite(y)) return y;
  }
  return fallback?.(x,z) ?? NaN;
}
