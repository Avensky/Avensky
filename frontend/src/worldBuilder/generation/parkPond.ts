import { emptyLayout, parseLayout, type LayoutObject, type V3, type WorldLayout } from "../document/layoutDocument.ts";
import { terrainPatch } from "../document/terrainGrid.ts";
import { COASTAL_MAP_ID } from "./coastalMap.ts";
import { colliderBox, excavateRoute } from "./excavation.ts";
import { landSurvey } from "./landSurvey.ts";
import { placePiece } from "./waterfrontCivics.ts";

export type PondKind = "duck" | "park";
const settings = {
  duck: { title: "Duck Pond", extent: 9, radiusX: 5.6, radiusZ: 3.8, centerX: 1.45, depth: 1.25, level: -.55, span: 9, cells: 18 },
  park: { title: "Park Pond", extent: 20, radiusX: 13.4, radiusZ: 8.2, centerX: 3.4, depth: 2.2, level: -.7, span: 17, cells: 24 },
};
type Pond = typeof settings[PondKind];

// A broad shelf at the right bank and a pinched inlet at the bridge keep open
// water visible from the path. The four outside edges meet a level park terrace.
function basinHeight(pond: Pond, x: number, z: number) {
  const v = z / pond.radiusZ;
  const u = (x - pond.centerX) / pond.radiusX - .11 * Math.sin(3.5 * v);
  const angle = Math.atan2(v, u);
  const radius = Math.hypot(u, v) / (1 + .09 * Math.sin(3 * angle + .5) + .055 * Math.cos(5 * angle));
  const t = Math.min(1, Math.max(0, (radius - .33) / .76));
  const edge = Math.min(1, Math.max(0, pond.extent - Math.max(Math.abs(x), Math.abs(z))));
  return 0 - pond.depth * (1 - t * t * (3 - 2 * t)) * edge;
}

// Any triangle touching the water plane has a submerged vertex. Cover its
// whole grid cell and let the exact triangulated bank conceal the buried lip.
function pondBasin(pond: Pond, prefix: string) {
  const rows = Array.from({ length: pond.cells + 1 }, (_, i) =>
    Array.from({ length: pond.cells + 1 }, (_, j): V3 => {
      const x = pond.extent * (2 * j / pond.cells - 1), z = pond.extent * (2 * i / pond.cells - 1);
      return [x, basinHeight(pond, x, z), z];
    }));
  const objects = [terrainPatch(prefix + "-bank", "Grassy banks and pond bed", rows, "#718353", "terrain-grid", "grass")];
  for (let i = 0; i < pond.cells; i++) {
    const a = rows[i], b = rows[i + 1];
    const wet = a.flatMap((p, j) => Math.min(p[1], b[j][1]) < pond.level ? [j] : []);
    if (!wet.length) continue;
    const lo = a[Math.max(0, wet[0] - 1)][0], hi = a[Math.min(pond.cells, wet[wet.length - 1] + 1)][0];
    const z = a[0][2], next = b[0][2];
    const water = colliderBox(prefix + "-water-" + i, "excavated-water",
      [(lo + hi) / 2, pond.level - .04, (z + next) / 2], [hi - lo, .04, next - z], "#56877c", 0, false);
    water.name = pond.title + " · sheltered water";
    objects.push(water);
  }
  return objects;
}

function footpath(id: string, name: string, sections: [number, number, number][]) {
  return terrainPatch(id, name, sections.map(([z, y, halfWidth]) =>
    [[-halfWidth, y, z], [halfWidth, y, z]]), "#aa9475", "terrain-grid", "dirt");
}

function footbridge(pond: Pond, prefix: string) {
  const end = pond.span / 2, floor = .06;
  // This module's stone piers and parapets share a measured triangle collider.
  // Its sockets run from local Z=0 to -30. Y=0 is the walking deck.
  const bridge = placePiece(prefix + "-footbridge", "kit-stone_middle", [0, floor, end]);
  bridge.size = [bridge.size[0] * .18, bridge.size[1] * .28, pond.span];
  bridge.name = "Stone garden footbridge";
  const near = footpath(prefix + "-north-path", "Gravel footpath", [
    [-pond.extent, .015, 1.3], [-end, floor, 1.18],
  ]);
  const far = footpath(prefix + "-south-path", "Gravel footpath", [
    [end, floor, 1.18], [pond.extent, .015, 1.3],
  ]);
  return [near, bridge, far];
}

function pondPlanting(pond: Pond, kind: PondKind, prefix: string, ground: ReturnType<typeof landSurvey>) {
  const objects: LayoutObject[] = [];
  const add = (suffix: string, piece: string, x: number, z: number, yaw: number, scale: number) => {
    const prop = placePiece(prefix + suffix, piece, [x, ground(x, z)!, z], yaw, scale);
    if (piece === "stage-prop-166") {
      // The public fallback keeps the bench silhouette when the staging art pack is absent.
      prop.parts = [
        {shape: "box", position: [0, .49, .06], size: [1, .10, .81], color: "#967652"},
        {shape: "box", position: [0, .78, -.40], size: [1, .36, .13], color: "#967652"},
        ...[-.34, .34].map((x) => ({shape: "box" as const, position: [x, .23, 0] as V3,
          size: [.065, .46, .72] as V3, color: "#54564d"})),
      ];
    }
    objects.push(prop);
  };
  if (kind === "duck") {
    add("-tree-0", "stage-tree-birch-1", -5.8, -5.6, 17, .43);
    add("-bench-0", "stage-prop-166", 4.1, 5.4, 180, 1);
  } else {
    add("-tree-0", "stage-tree-birch-1", -11, -11, 24, .75);
    add("-tree-1", "stage-tree-birch-2", -15, -5.5, -32, .52);
    add("-tree-2", "stage-tree-maple-2", 12, 13, -20, .68);
    add("-tree-3", "stage-tree-birch-3", 14.1, -10.7, 12, .54);
    add("-bench-0", "stage-prop-166", 4.8, 10.2, 180, 1);
    add("-bench-1", "stage-prop-166", -8.6, -6.8, 35, 1);
  }
  // Two small clumps leave the near bank open for the view from the crossing.
  const shoreline = [[.9, -.32, 1.05], [.95, -.19, .68], [.86, -.47, .52],
    [-.63, .64, .88], [-.71, .53, .53], [.38, -.94, .45]];
  shoreline.forEach(([u, v, width], i) => {
    const x = pond.centerX + u * pond.radiusX, z = v * pond.radiusZ;
    const w = width * (kind === "duck" ? .68 : 1.35);
    const stone = colliderBox(prefix + "-stone-" + i, "scenic-rock",
      [x, ground(x, z)! - .12 * w, z], [w, .58 * w, .78 * w],
      ["#7c8073", "#818474", "#777c70"][i % 3], i * 71, false);
    stone.name = "Waterline stone";
    objects.push(stone);
  });
  return objects;
}

/** Self-contained terrace with no global ground, access road or spawns. The
 * duck garden fits an 18 m square, the park a 40 m square. Both path mouths
 * meet grade at local X=0 on the two Z boundaries. */
export function pondGarden(kind: PondKind): LayoutObject[] {
  const pond = settings[kind], prefix = kind + "-pond";
  const basin = pondBasin(pond, prefix);
  return [...basin, ...footbridge(pond, prefix), ...pondPlanting(pond, kind, prefix, landSurvey(basin))];
}

/** New playable project or source for the editor's chunk placement. Keep the
 * access road and both team starts on dry land outside the garden footprint. */
export function parkPond(kind: PondKind): WorldLayout {
  const pond = settings[kind], prefix = kind + "-pond", e = pond.extent;
  const width = e + 10, roadZ = e + 8;
  const garden = pondGarden(kind);
  const approach = excavateRoute(emptyLayout(COASTAL_MAP_ID), {
    kind: "road", points: [[-width, 0, roadZ], [width, 0, roadZ]], width: 7,
    depth: 4, height: 5, resolution: 2, rails: false, waterfall: false,
  }).doc.objects[0];
  approach.id = prefix + "-access-road";
  approach.name = "Park access road";
  const lawn = (suffix: string, left: number, right: number, start: number, end: number) =>
    terrainPatch(prefix + "-" + suffix, "Park lawn", [
      [[left, -.065, start], [right, -.065, start]], [[left, -.065, end], [right, -.065, end]],
    ], "#718353", "terrain-grid", "grass");
  const access = [approach, footpath(prefix + "-entry", "Park entrance", [
    [e, .015, 1.3], [roadZ - 3.5, .015, 1.6],
  ]), lawn("road-verge", -width, width, e, roadZ + 7), lawn("north-lawn", -width, width, -e - 4, -e),
    lawn("west-lawn", -width, -e, -e, e), lawn("east-lawn", e, width, -e, e)];
  const groups = [garden, access].map((pieces, i) => ({ id: i ? "entrance" : "garden",
    name: i ? "Park entrance" : pond.title, kind: "district", parentId: null, objectIds: pieces.map(p => p.id) }));
  return parseLayout({ ...emptyLayout(COASTAL_MAP_ID), title: pond.title, repeat: false, ground: false, groups,
    spawns: [
      { id: "spawn-red-1", team: "red", position: [-width / 2, 0, roadZ - 1.65], yaw: 90 },
      { id: "spawn-blue-1", team: "blue", position: [width / 2, 0, roadZ + 1.65], yaw: -90 },
    ], objects: [...garden, ...access] });
}
