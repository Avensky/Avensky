import strandTrace from "./strandTrace.json" with { type: "json" };
import { coastHeight } from "../../world/regionalRelief.ts";
import type { V3 } from "../document/layoutDocument.ts";
import { bayLaneProfiles } from "./bayLaneProfiles.ts";
import type { BaySection } from "./baySector.ts";

type XZ = readonly number[];
export type StrandGap = { fromM: number; toM: number; reason: string };
export type StrandStation = { x: number; y: number; z: number; distanceM: number; gradePct: number };

const profile = bayLaneProfiles.strand;
// build-strand-district.py at 9559a36d: sigma 28 half-metre samples,
// 45 mm pavement allowance, 18 mm change per half metre in either direction.
const sigma = 14, limitPct = 3.6, lift = .045;
const run = (a: XZ, b: XZ) => Math.hypot(b[0] - a[0], b[1] - a[1]);

// Resample along the registered line, preserving both ends. A map label,
// bounding box or corridor search cut is never a substitute for this line.
function resample(trace: readonly XZ[]) {
  if (trace.length < 2 || trace.some(p => p.length !== 2 || !p.every(Number.isFinite))) {
    throw Error("Supply the connected Silver Strand centreline in native metres.");
  }
  const path = trace.filter((p, i) => !i || run(trace[i-1], p) > 0);
  if (path[0][1] < path.at(-1)![1]) path.reverse();
  const chain = [0];
  for (let i = 1; i < path.length; i++) chain.push(chain[i-1] + run(path[i-1], path[i]));
  const length = chain.at(-1)!;
  if (length < 1 || length > 25000) throw Error("Check the Silver Strand route length and projection.");
  const steps = Math.ceil(length / 8), pts: XZ[] = [path[0]], distance = [0];
  let j = 1;
  for (let i = 1; i <= steps; i++) {
    const s = length * i / steps;
    while (j < path.length - 1 && chain[j] < s) j++;
    const a = path[j-1], b = path[j], f = (s - chain[j-1]) / (chain[j] - chain[j-1]);
    const p = i === steps ? path.at(-1)! : [a[0] + f * (b[0] - a[0]), a[1] + f * (b[1] - a[1])];
    const m = run(pts[i-1], p);
    if (m < .1) throw Error("Check duplicate or reversing Silver Strand points.");
    pts.push(p);
    distance.push(distance[i-1] + m);
  }
  return { pts, distance };
}

// Check the complete width, including both shoulders, every two metres.
// A wet cut blocks the segment. No interpolation through a channel.
function dry(a: XZ, b: XZ) {
  const dx = b[0]-a[0], dz = b[1]-a[1], d = run(a, b);
  for (let i = 0; i <= 4; i++) {
    for (const u of [-10, -5, 0, 5, 10]) {
      const x = a[0] + i * dx / 4 - u * dz / d;
      const z = a[1] + i * dz / 4 + u * dx / d;
      if (!(coastHeight(x, z) > 0)) return false;
    }
  }
  return true;
}

function grade(pts: XZ[], distance: number[], first: number, last: number) {
  const raw = pts.slice(first, last + 1).map(([x, z]) => coastHeight(x, z));
  const guide = raw.map((_, i): V3 => {
    let weight = 0, sum = 0;
    for (let j = Math.max(0, i - 6); j <= Math.min(i + 6, raw.length - 1); j++) {
      const d = (distance[first+i] - distance[first+j]) / sigma;
      const w = Math.exp(-.5 * d * d);
      weight += w;
      sum += raw[j] * w;
    }
    const [x, z] = pts[first+i];
    return [x, sum / weight + lift, z];
  });
  for (const direction of [1, -1]) {
    for (let i = direction === 1 ? first : last; i + direction >= first && i + direction <= last; i += direction) {
      const n = i + direction, drop = limitPct / 100 * Math.abs(distance[n] - distance[i]);
      guide[n-first][1] = Math.max(guide[n-first][1], guide[i-first][1] - drop);
    }
  }
  return guide;
}

// Narrow QA substrate for buildBaySector. It has no walls or embankment,
// no part in a protected opening and no effect on the regional DEM.
// Extend the two ends by 1 mm for the terrain grid's seven-digit rounding.
function support(guide: V3[], positions: number[], indices: number[]) {
  const normals = guide.slice(1).map(([x,, z], i) => {
    const dx = x - guide[i][0], dz = z - guide[i][2], d = Math.hypot(dx, dz);
    return [-dz / d, dx / d];
  });
  guide.forEach(([x, y, z], i) => {
    const a = normals[Math.max(0, i - 1)], b = normals[Math.min(i, normals.length - 1)];
    const scale = (profile.width / 2 + .1) / (1 + a[0] * b[0] + a[1] * b[1]);
    const dx = (a[0] + b[0]) * scale, dz = (a[1] + b[1]) * scale;
    if (!(Math.hypot(dx, dz) <= 10)) throw Error("Review the bend before grading the Silver Strand.");
    const end = i === 0 ? -.001 : i === guide.length - 1 ? .001 : 0;
    const k = positions.length / 3;
    for (const side of [1, -1]) {
      positions.push(x + side * dx + end * a[1], y - .1, z + side * dz - end * a[0]);
    }
    if (i) indices.push(k-2, k, k-1, k-1, k, k+1);
  });
}

/**
 * Use one TIGER/Line carriageway as the approximate 2+2 centreline at
 * 1:1, station zero at its IB end. This is a road grade estimate.
 * Supply known deck, portal and other protected intervals in that direction.
 * A dry survey cell alone cannot identify a crossing or prove vehicle support.
 * No inference onto Orange Avenue, Palm Avenue or the Coronado Bridge.
 */
export function estimateStrandGrade(trace: readonly XZ[] = strandTrace, exclusions: readonly StrandGap[] = []) {
  const { pts, distance } = resample(trace);
  const lengthM = distance.at(-1)!;
  for (const gap of exclusions) {
    if (!(gap.fromM >= 0 && gap.toM > gap.fromM && gap.toM <= lengthM + .01 && gap.reason.trim())) {
      throw Error("Check the protected station interval.");
    }
  }
  const sections: BaySection[] = [], stations: StrandStation[] = [], gaps: StrandGap[] = [];
  const ground = { positions: [] as number[], indices: [] as number[] };
  const sectionGround: (typeof ground)[] = [];
  let maxGradePct = 0, coveredM = 0;

  function emit(first: number, last: number) {
    if (first === last) return;
    const line = grade(pts, distance, first, last);
    support(line, ground.positions, ground.indices);
    coveredM += distance[last] - distance[first];
    let startStation = distance[first], guide: V3[] = [];
    function publish() {
      // Bound the existing triangle preflight cost to one chunk. This
      // local QA strip overlaps the ends only for an isolated test.
      const local = { positions: [] as number[], indices: [] as number[] };
      support(guide, local.positions, local.indices);
      sectionGround.push(local);
      sections.push({
        id: "strand-" + sections.length, profile: "strand", structure: "road", guide, startStation,
        source: "SR-75 centreline, regional relief estimate, Silver Strand 2+2",
      });
    }
    line.forEach(([x,y,z], i) => {
      const distanceM = distance[first+i], prevM = distance[first+i-1];
      const gradePct = i ? 100 * (y - line[i-1][1]) / (distanceM - prevM) : 0;
      maxGradePct = Math.max(maxGradePct, Math.abs(gradePct));
      stations.push({ x, y, z, distanceM, gradePct });
      if (distanceM - startStation > 480) {
        // Split on the tangent, never at a bend. Both pieces then use
        // identical cross sections and continuous dashed paint stationing.
        const [ax, ay, az] = line[i-1];
        const seam: V3 = [(x+ax)/2, (y+ay)/2, (z+az)/2];
        guide.push(seam);
        publish();
        startStation = (distanceM + prevM) / 2;
        guide = [seam];
      }
      guide.push([x, y, z]);
    });
    publish();
  }
  let start = 0;
  for (let i = 1; i < pts.length; i++) {
    const fromM = distance[i-1], toM = distance[i];
    const protectedCut = exclusions.find(g => fromM < g.toM && toM > g.fromM);
    const reason = protectedCut?.reason ?? (dry(pts[i-1], pts[i]) ? null : "water or unresolved shore");
    if (!reason) continue;
    emit(start, i-1);
    const last = gaps.at(-1);
    if (last && last.toM === fromM && last.reason === reason) last.toM = toM;
    else gaps.push({ fromM, toM, reason });
    start = i;
  }
  emit(start, pts.length - 1);
  const qa = {
    lengthM, coveredM, maxGradePct, limitPct, continuous: gaps.length === 0,
    forward: profile.forward, backward: profile.backward, widthM: profile.width,
  };
  return { sections, stations, gaps, qa, ground, sectionGround };
}
