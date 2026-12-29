import type { LayoutObject, V3 } from "../document/layoutDocument.ts";
import { terrainPatch, validateTerrain } from "../document/terrainGrid.ts";
import { bayLaneProfiles } from "./bayLaneProfiles.ts";
import { placeApproachFixtures, type StreetApproaches } from "./bayStreetFixtures.ts";

export type BayRoadInput = {
  id: string;
  profile: keyof typeof bayLaneProfiles;
  // Pavement center in metres, ordered in the forward direction. Elevation
  // is the driving surface at this station, including the approach grade.
  guide: V3[];
  leftShoulders?: number[];
  rightShoulders?: number[];
  startStation?: number;
  // A widening apron or pocket must not displace the retained lanes.
  guideAtLaneCenter?: boolean;
  // Authored inbound endpoints only, never inferred from an ordinary bend.
  controls?: StreetApproaches;
};

const distance = (a: V3, b: V3) => Math.hypot(b[0] - a[0], b[2] - a[2]);
const between = (a: V3, b: V3, t: number): V3 => [
  a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t,
];

// One source for the physical lane ribbons, directed navigation, shoulder
// edges and paint. A GPS trace alone supplies none of the lane semantics.
export function generateBayRoad(input: BayRoadInput) {
  const { id, guide, profile, startStation = 0 } = input;
  if (typeof profile !== "string" || !Object.hasOwn(bayLaneProfiles, profile)) throw Error("Confirm the road section before generating lanes.");
  const spec = bayLaneProfiles[profile];
  if (!/^[a-zA-Z0-9_-]{1,48}$/.test(id) || !Number.isFinite(startStation) || Math.abs(startStation) > 1e7 ||
      guide.length < 2 || guide.length > 2048 || guide.some(p => p.length !== 3 || !p.every(x => Number.isFinite(x) && Math.abs(x) < 100000))) {
    throw Error("Invalid road ID, station or guide.");
  }
  const { forward, backward, median, laneWidth, curbMargin } = spec;
  function shoulders(values: number[] | undefined) {
    if (values && values.length !== guide.length) throw Error("Check the shoulder station count.");
    return guide.map((_, i) => {
      const w = values ? values[i] : spec.shoulder;
      if (w == null || !Number.isFinite(w) || w < 0) throw Error("Confirm the shoulder width at each station.");
      return w + curbMargin;
    });
  }
  const left = shoulders(input.leftShoulders), right = shoulders(input.rightShoulders);
  if (input.controls !== undefined && (profile !== "localStreet" ||
      [...left, ...right].some(w => w !== spec.shoulder))) {
    throw Error("Use the two-lane local street with standard shoulders for approach controls.");
  }
  const stations = [startStation];
  const normals = guide.slice(1).map((p, i) => {
    const a = guide[i], length = distance(a, p);
    if (length < .01) throw Error("Remove duplicate road stations.");
    stations.push(stations[i] + length);
    return [(a[2] - p[2]) / length, (p[0] - a[0]) / length];
  });
  if (stations.at(-1)! - startStation > 4000) throw Error("Split the guide at a road section boundary.");
  const frames = guide.map((_, i) => {
    const a = normals[Math.max(0, i - 1)], b = normals[Math.min(i, normals.length - 1)];
    const denominator = 1 + a[0] * b[0] + a[1] * b[1];
    if (denominator < .1) throw Error("Road reverses at a station.");
    return [(a[0] + b[0]) / denominator, (a[1] + b[1]) / denominator];
  });
  const trafficWidth = (forward + backward) * laneWidth + median;
  const edge = guide.map((_, i) => ((input.guideAtLaneCenter ? 0 : left[i] - right[i]) - trafficWidth) / 2);
  const offset = (i: number, u: number, lift = 0): V3 => [
    guide[i][0] + frames[i][0] * u, guide[i][1] + lift, guide[i][2] + frames[i][1] * u,
  ];
  type Cut = (i: number) => number;
  const at = (u: number): Cut => i => edge[i] + u;
  // A tapered shoulder can disappear into the divider. Retain a 2 mm
  // outer lip there to prevent a collapsed collision triangle. Lane cuts
  // and the actual driving paths still terminate exactly at the socket.
  const outsideL: Cut = i => edge[i] - Math.max(.002, left[i]);
  const outsideR: Cut = i => edge[i] + trafficWidth + Math.max(.002, right[i]);
  for (let i = 1; i < guide.length; i++) {
    const n = normals[i - 1];
    for (const line of [outsideL, outsideR]) {
      const a = offset(i - 1, line(i - 1)), b = offset(i, line(i));
      if ((b[0] - a[0]) * n[1] - (b[2] - a[2]) * n[0] <= 0) {
        throw Error("Road edge folds back. Increase the bend radius.");
      }
    }
  }

  const objects: LayoutObject[] = [];
  const lanes: { id: string; points: V3[] }[] = [];
  function pavement(name: string, lo: Cut, hi: Cut, direction: -1 | 0 | 1) {
    const rows = guide.map((_, i) => [offset(i, hi(i)), offset(i, lo(i))]);
    if (direction === -1) rows.reverse().forEach(row => row.reverse());
    const obj = terrainPatch(id + "-" + name, name, rows, "#45494a", "terrain-grid", "firm");
    obj.terrain!.traffic = direction ? "one-way" : "apron";
    validateTerrain(obj.terrain);
    objects.push(obj);
    if (direction) lanes.push({ id: obj.id, points: rows.map(([a, b]) => between(a, b, .5)) });
  }
  if (left.some(Boolean)) pavement("left", outsideL, at(0), 0);
  if (right.some(Boolean)) pavement("right", at(trafficWidth), outsideR, 0);
  const split = backward * laneWidth;
  if (median) pavement("median", at(split), at(split + median), 0);
  for (let i = 0; i < forward + backward; i++) {
    const start = i * laneWidth + (i >= backward ? median : 0);
    pavement("lane-" + i, at(start), at(start + laneWidth), i < backward ? -1 : 1);
  }

  // Travel-distance dash phase continues across chunk boundaries. Each end
  // follows the same interpolated grade as its strip, even on a crest.
  function paint(name: string, lateral: number, yellow: boolean, dashed = false) {
    const rows = guide.map((_, i) => [.07, -.07].map(delta => offset(i, edge[i] + lateral + delta, .022)));
    function mark(key: string, bands: V3[][]) {
      const stripe = terrainPatch(id + "-" + name + key, "Road marking", bands, yellow ? "#e4b638" : "#e9e6cd");
      stripe.solid = false;
      validateTerrain(stripe.terrain!);
      objects.push(stripe);
    }
    if (!dashed) return mark("", rows);
    let next = Math.floor(startStation / 10) * 10, count = 0, segment = 0;
    const end = stations.at(-1)!;
    for (; next < end; next += 10) {
      const a = Math.max(next, startStation), b = Math.min(next + 3, end);
      if (b - a < .01) continue;
      while (stations[segment + 1] <= a) segment++;
      const sample = (s: number) => rows[segment].map((p, j) => between(p, rows[segment + 1][j],
        (s - stations[segment]) / (stations[segment + 1] - stations[segment])));
      const strip = [sample(a)];
      while (stations[segment + 1] < b) {
        segment++;
        if (stations[segment] - a > .001 && b - stations[segment] > .001) strip.push(rows[segment]);
      }
      strip.push(sample(b));
      mark("-" + count++, strip);
    }
  }
  paint("inner", .09, !backward);
  paint("outer", trafficWidth - .09, false);
  if (backward) {
    paint("divide-a", split - .1, true);
    paint("divide-b", split + median + .1, true);
  }
  for (let i = 1; i < forward + backward; i++) {
    if (i !== backward) paint("dash-" + i, i * laneWidth + (i > backward ? median : 0), false, true);
  }
  if (input.controls !== undefined) {
    // Each arm uses its own directed ribbon. The backward lane arrives at
    // the guide start, the forward lane at the guide end.
    objects.push(...placeApproachFixtures(id, input.controls, guide, lanes, (i, side, fraction) =>
      offset(i, edge[i] + (side === "start" ? 0 : split + median) + fraction * laneWidth, .022)));
  }
  return { objects, lanes, endStation: stations.at(-1)! };
}
