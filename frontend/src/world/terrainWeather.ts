import type { MapSnapshot } from "../store/world/worldStore.ts";
import type { V3 } from "../worldBuilder/document/layoutDocument.ts";
import { terrainIndices } from "../worldBuilder/document/terrainGrid.ts";
import { smooth } from "./weather.ts";

// Match weather/terrain.rs. Regional maps use a coarser lattice within the same work budget.
// A missing corner contributes neutral exposure, including offshore.
const cache = new WeakMap<MapSnapshot, Relief>();
const key = (i: number, j: number) => i + j * 1_000_000;
export class Relief {
  readonly step: number;
  constructor(step = 12) { this.step = step; }
  location(k: number) {
    const j = Math.round(k / 1_000_000);
    return [(k - j * 1_000_000) * this.step, j * this.step];
  }
  adjacent(k: number, di: number, dj: number) {
    return this.heights.get(k + key(di, dj));
  }
  heights = new Map<number, number>();
  budget = 400_000;

  triangle(a: V3, b: V3, c: V3) {
    const { step } = this;
    const ux = b[0]-a[0], uz = b[2]-a[2], vx = c[0]-a[0], vz = c[2]-a[2];
    const det = ux*vz - uz*vx;
    if (Math.abs(det) < 1e-6) return;
    const left = Math.ceil(Math.min(a[0], b[0], c[0]) / step);
    const right = Math.floor(Math.max(a[0], b[0], c[0]) / step);
    const top = Math.ceil(Math.min(a[2], b[2], c[2]) / step);
    const bottom = Math.floor(Math.max(a[2], b[2], c[2]) / step);
    this.budget -= (right-left+1)*(bottom-top+1);
    if (this.budget < 0) return;
    for (let j=top; j<=bottom; j++) for (let i=left; i<=right; i++) {
      const x=i*step-a[0], z=j*step-a[2];
      const u=(x*vz-z*vx)/det, v=(z*ux-x*uz)/det;
      if (u < -1e-5 || v < -1e-5 || u+v > 1.00001) continue;
      const k=key(i,j), y=a[1]+u*(b[1]-a[1])+v*(c[1]-a[1]);
      this.heights.set(k, Math.max(y, this.heights.get(k) ?? -Infinity));
    }
  }

  sample(x: number, z: number, neutral: number) {
    const { step } = this;
    const i=Math.floor(x/step), j=Math.floor(z/step);
    const u=x/step-i, v=z/step-j;
    const row = (r: number) => (1-u)*(this.heights.get(key(i,r)) ?? neutral)
      + u*(this.heights.get(key(i+1,r)) ?? neutral);
    return (1-v)*row(j) + v*row(j+1);
  }

  exposure(x: number, y: number, z: number, wx: number, wz: number) {
    const speed = Math.hypot(wx,wz);
    if (speed < .01) return 1;
    const rise = (d: number) => this.sample(x-d*wx/speed,z-d*wz/speed,y)-y;
    const near = rise(36), far = rise(84);
    const lee = Math.max(smooth(3,29,near), .78*smooth(4,33,far));
    const crest = smooth(6,30,-near) * (1-lee);
    return 1 - .52*lee + .16*crest;
  }

  // Moist air settles below nearby slopes, even with a cross-valley wind.
  basin(x: number, y: number, z: number) {
    const wall = (dx: number, dz: number) => smooth(3,30,this.sample(x+dx,z+dz,y)-y);
    return Math.min(1, .6*(wall(48,0)+wall(-48,0)+wall(0,48)+wall(0,-48)));
  }
}

export function reliefFor(map?: MapSnapshot | null) {
  const layout = map?.authored_layout;
  if (!map || !layout || layout.repeat !== false) return;
  const cached = cache.get(map);
  if (cached) return cached;
  const field = new Relief(map.map_id === "mini_san_diego" ? 24 : 12);
  const [ax,az] = map.layout.kind === "fixed_grid" ? map.layout.origin : [0,0];
  for (const o of layout.objects) {
    if (!o.solid || !(o.piece === "terrain-grid" || o.piece === "coastal-land" || o.piece.startsWith("mountain-"))) continue;
    const angle=o.yaw*Math.PI/180, c=Math.cos(angle), s=Math.sin(angle);
    const point = ([x,y,z]: V3): V3 => [
      ax*map.cell[0]+o.position[0]+c*x*o.size[0]+s*z*o.size[2], o.position[1]+y*o.size[1],
      az*map.cell[1]+o.position[2]-s*x*o.size[0]+c*z*o.size[2],
    ];
    if (o.terrain) {
      const points=o.terrain.points.map(point), indices=terrainIndices(o.terrain);
      for (let i=0; i<indices.length; i+=3)
        field.triangle(points[indices[i]],points[indices[i+1]],points[indices[i+2]]);
    } else for (const p of o.parts) {
      if (p.solid === false || p.shape !== "box") continue;
      const [x,y,z]=p.position, [w,h,d]=p.size;
      const corner=(a: number,b: number) => point([x+a*w,y+h/2,z+b*d]);
      const a=corner(-.5,-.5), b=corner(-.5,.5), c=corner(.5,-.5);
      field.triangle(a,b,c);
      field.triangle(c,b,corner(.5,.5));
    }
    if (field.budget < 0) { field.heights.clear(); break; }
  }
  cache.set(map, field);
  return field;
}

// One world-aligned mask shared by all sea tiles. Leave a clear border so
// clamped UVs cannot repeat a strip of surf beyond the authored coast.
export function shoreMask(field: Relief | undefined, level: number) {
  const land: [number,number][] = [];
  let left=Infinity, right=-Infinity, top=Infinity, bottom=-Infinity;
  for (const [k,y] of field?.heights ?? []) {
    if (y < level) continue;
    const j=Math.round(k/1_000_000), i=k-j*1_000_000;
    left=Math.min(left,i); right=Math.max(right,i);
    top=Math.min(top,j); bottom=Math.max(bottom,j);
    land.push([i,j]);
  }
  const size = land.length ? 256 : 1;
  const pixels = new Uint8Array(size*size);
  const stride = Math.max(1,Math.ceil(Math.max(right-left,bottom-top)/(size-9)));
  if (!field || !land.length) return { pixels, size, x: 0, z: 0, span: 1 };
  const stamps: [number, number, number][] = [];
  for (let v=-3; v<=3; v++) for (let u=-3; u<=3; u++) {
    const weight = Math.round(255*(1-smooth(0,3,Math.hypot(u,v)*stride)));
    if (weight > 0) stamps.push([u,v,weight]);
  }
  for (const [i,j] of land) {
    const x=Math.round((i-left)/stride)+4, z=Math.round((j-top)/stride)+4;
    for (const [u,v,weight] of stamps) {
      const index = (z+v)*size+x+u;
      pixels[index] = Math.max(pixels[index], weight);
    }
  }
  return { pixels, size, x:(left-4.5*stride)*field.step, z:(top-4.5*stride)*field.step, span:size*stride*field.step };
}
