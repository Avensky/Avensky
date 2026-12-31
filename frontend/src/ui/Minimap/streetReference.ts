import trace from "../../worldBuilder/roads/strandTrace.json" with { type: "json" };
import guides from "../../worldBuilder/roads/loganGuides.json" with { type: "json" };
import { cityFit, type CityPoint } from "./cityChart.ts";

// 2025 Census TIGER/Line centerlines in the native 1:1 frame. Each source
// part starts a new path. Neither crossings nor name matches create turns.
const strand={name:"Silver Strand",points:trace,deck:false};
const all=[...guides,strand];
export const referenceNames = [...new Set(all.map(g => g.name))].sort();
const parts = all.map(g => ({
  ...g, d: "M" + g.points.map(([x, z]) => x + " " + z).join("L"),
}));

export function streetReference(name: string, aspect: number) {
  const lines = name === "district" ? parts.filter(p => !p.deck && p.name!==strand.name)
    : name ? parts.filter(p => p.name === name) : parts.filter(p=>p.name!==strand.name);
  if (!lines.length) return null;
  let west = Infinity, north = Infinity, east = -Infinity, south = -Infinity;
  for (const line of lines) for (const [x,z] of line.points) {
    west = Math.min(west, x); east = Math.max(east, x);
    north = Math.min(north, z); south = Math.max(south, z);
  }
  return { lines, x: (west + east)/2, z: (north + south)/2,
    range: cityFit(east - west + 120, south - north + 120, aspect) };
}
type Reference = NonNullable<ReturnType<typeof streetReference>>;

// A tap in comparison mode inspects a reference only. Measure against each
// real segment, never the chord between two disconnected parts of a street.
export function streetAt(reference: Reference, point: CityPoint, unit: number) {
  let name = "", nearest = 14 * unit;
  for (const part of reference.lines) for (let i = 1; i < part.points.length; i++) {
    const [x, z] = part.points[i-1], [bx, bz] = part.points[i];
    const dx = bx - x, dz = bz - z;
    const t = Math.min(1, Math.max(0, ((point.x-x)*dx + (point.z-z)*dz)/(dx*dx + dz*dz || 1)));
    const distance = Math.hypot(point.x-x-t*dx, point.z-z-t*dz);
    if (distance < nearest) { name = part.name; nearest = distance; }
  }
  return name;
}

// Place labels beside visible source segments and leave room for the scale
// bar, other labels, garage markers and the car. Offscreen parts stay silent.
export function streetLabels(reference: Reference, center: CityPoint, width: number, height: number,
  unit: number, markers: CityPoint[]) {
  const labels: (CityPoint & { name: string; dx: number; dy: number })[] = [];
  if (width < 120 || height < 60 || !(unit > 0)) return labels;
  const sx = (x: number) => (x - center.x)/unit + width/2;
  const sz = (z: number) => (z - center.z)/unit + height/2;
  const busy = markers.map(p => [sx(p.x)-44, sz(p.z)-25, sx(p.x)+44, sz(p.z)+26]);
  busy.push([0,height-42,170,height], [width/2-12,0,width/2+12,27]);
  // Try segments closest to the center first, even on spans with no visible vertices.
  for (const name of referenceNames) {
    const candidates = [];
    for (const part of reference.lines) {
      if (part.name !== name) continue;
      for (let i=1; i<part.points.length; ++i) {
        const [ax,az] = part.points[i-1], [bx,bz] = part.points[i];
        const dx = bx-ax, dz = bz-az;
        const t = Math.max(0, Math.min(1, ((center.x-ax)*dx + (center.z-az)*dz)/(dx*dx + dz*dz || 1)));
        const x = ax+t*dx, z = az+t*dz;
        if (sx(x) < 4 || sx(x) > width-4 || sz(z) < 4 || sz(z) > height-4) continue;
        candidates.push({ x, z, distance: Math.hypot(center.x-x, center.z-z) });
      }
    }
    candidates.sort((a,b) => a.distance-b.distance);
    const length = 7.6 * name.length;
    search: for (const {x,z} of candidates) {
      for (const [dx,dy] of [[11,-15],[-11,15],[11,15],[-11,-15]]) {
        const left = sx(x) + dx - (dx < 0 ? length : 0), top = sz(z) + dy - 10;
        const right = left + length, bottom = top + 20;
        if (left < 4 || top < 4 || right > width-4 || bottom > height-4 ||
          busy.some(([l,t,r,b]) => l < right && left < r && t < bottom && top < b)) continue;
        busy.push([left-3, top-2, right+3, bottom+2]);
        labels.push({x,z,name,dx,dy});
        break search;
      }
    }
  }
  return labels;
}
