import { readFile, writeFile } from "node:fs/promises";
import { TIMES_SQUARE_MAP } from "../frontend/src/store/selection/worldCatalogCore.ts";
import { makePieceObject, pieceById } from "../frontend/src/worldBuilder/document/layoutDocument.ts";
import { parseMapDocument, withLayoutMap } from "../frontend/src/worldBuilder/document/mapDocument.ts";
import { modelAsset, newModel } from "../frontend/src/worldBuilder/models/modelCatalog.ts";
import { timesSquareModel } from "../frontend/src/worldBuilder/props/timesSquareSource.ts";

const pack = JSON.parse(await readFile(new URL("../avenlab-server/src/assets/models/times-square.json", import.meta.url), "utf8"));
const output = new URL(`../avenlab-server/src/assets/blocks/${TIMES_SQUARE_MAP}_colliders.json`, import.meta.url);
const districtId = "times-square-district";
const buildings = new Map(pack.buildings.map(building => [building.id, building]));
const district = { id: districtId, name: "Times Square", kind: "district", parentId: null, objectIds: [] };
const groups = [district];
const scopes = new Map();

// The single visual and its separately selectable surveyed pieces share one origin.
// Locked pieces keep the original shell, surfaces and fitted footprints aligned.
const visual = makePieceObject(pieceById("stage-times-square"), "times-square-art", "Times Square streetscape", [0, 0, 0], 0);
visual.locked = true;
visual.solid = false;
district.objectIds.push(visual.id);
const objects = [visual];
// The shared editor exporter derives the road datum from the first floor prefab.
// Place the actual asphalt first so saving this map again preserves street height.
const placements = [...pack.placements].sort((a, b) => Number(buildings.has(a.asset)) - Number(buildings.has(b.asset)));
for (const { asset: id, position } of placements) {
  const asset = modelAsset(id);
  if (!asset) throw new Error(`Unregistered Times Square model ${id}`);
  const building = buildings.get(id);
  const object = {
    id, name: building?.label ?? asset.label, piece: `prefab-${id}`, position,
    size: asset.size, yaw: 0, color: building ? "#83878c" : "#53575c",
    locked: true, solid: true, parts: [], model: newModel(asset),
  };
  objects.push(object);
  if (!building) {
    district.objectIds.push(id);
    continue;
  }
  const side = ["west", "east", "central"].find(side => id.startsWith(`times-square-${side}-`));
  if (!side) throw new Error(`Missing geographic block for ${id}`);
  if (!scopes.has(side)) {
    const name = `${side[0].toUpperCase()}${side.slice(1)} buildings`;
    const block = { id: `times-square-block-${side}`, name, kind: "block", parentId: districtId, objectIds: [] };
    groups.push(block);
    scopes.set(side, block);
  }
  groups.push({ id: `group-${id}`, name: building.label, kind: "building", parentId: scopes.get(side).id,
    objectIds: [id], bounds: { min: building.min, max: building.max } });
}

// At each cut edge of the finite source, run from the end of the roadside
// sidewalk to the next facing building. The cross streets inside the city stay open.
const sideStreets = [[-238.98, -188.46], [-154.10, -116.75], [-64.37, -30.26], [34.37, 68.29], [126.13, 164.34]];
const streetEnds = [
  { side: "north", axis: 2, line: -237.8, yaw: 0, spans: [[-159.36, -137.97], [-99.47, -68.86], [68.86, 99.47], [137.97, 159.36]] },
  { side: "south", axis: 2, line: 237.8, yaw: 180, spans: [[-122.67, -64.92], [-18.40, 18.40], [64.92, 122.67]] },
  { side: "west", axis: 0, line: -158, yaw: 90, spans: sideStreets },
  { side: "east", axis: 0, line: 158, yaw: -90, spans: sideStreets },
];
const barrierPiece = pieceById("barrier");
for (const { side, axis, line, yaw, spans } of streetEnds) {
  for (const [index, [start, end]] of spans.entries()) {
    const id = `times-square-end-${side}-${index + 1}`;
    const position = [0, pack.streetY, 0];
    position[axis] = line;
    position[2 - axis] = (start + end) / 2;
    const object = makePieceObject(barrierPiece, id, `Road closed · ${side} ${index + 1}`, position, yaw);
    object.size = [end - start, 1.25, barrierPiece.size[2]];
    object.locked = true;
    // One continuous traffic barrier per exit avoids wheel-catching joins. Keep
    // the stock painted face at its usual spacing across the longer runs.
    const [body, marker] = object.parts;
    const count = Math.ceil(object.size[0] / barrierPiece.size[0]);
    object.parts = [body, ...Array.from({ length: count }, (_, i) => ({ ...marker,
      position: [(i + 0.5) / count - 0.5, marker.position[1], marker.position[2]],
      size: [marker.size[0] / count, marker.size[1], marker.size[2]],
    }))];
    objects.push(object);
    district.objectIds.push(id);
  }
}

const layout = {
  format: "avenlab-world-layout", version: 1, map_id: TIMES_SQUARE_MAP, title: "Times Square",
  base: "replace", ground: false, repeat: false, objects, groups,
  // Opposing boulevards are open for the full distance between both cross streets.
  spawns: [
    { id: "spawn-red-1", team: "red", position: [-85, pack.streetY, 120], yaw: 180 },
    { id: "spawn-blue-1", team: "blue", position: [85, pack.streetY, -120], yaw: 0 },
  ],
};
const map = withLayoutMap({
  schema_version: 2, map_id: TIMES_SQUARE_MAP, coordinate_system: { units: "meters", up_axis: "y", forward_axis: "+z" },
  metadata: { name: "Times Square", description: "Drive the two boulevards and their connecting cross streets between the Times Square towers.",
    attribution: { ...timesSquareModel.credit, changes: "Scaled to metres and fitted with street surfaces and building collision." } },
  layout: { kind: "fixed_grid", origin: [0, 0], size: [1, 1] },
  cell: [400, 520], surface: { road_y: pack.streetY }, visuals: [], roads: [], buildings: [],
}, layout);
if (map.surface.road_y !== pack.streetY) throw new Error("Times Square road datum differs from the measured asphalt");
parseMapDocument(map);
const bytes = JSON.stringify(map, null, 2) + "\n";
if (process.argv.includes("--check")) {
  if (await readFile(output, "utf8") !== bytes) throw new Error("Times Square map is stale. Run node scripts/build-times-square.mjs");
} else {
  await writeFile(output, bytes);
}
console.log(`Times Square: ${buildings.size} surveyed buildings, ${placements.length - buildings.size} road surfaces, ${streetEnds.reduce((sum, edge) => sum + edge.spans.length, 0)} closed street exits.`);
