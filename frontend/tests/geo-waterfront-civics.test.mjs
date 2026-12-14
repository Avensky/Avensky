import assert from "node:assert/strict";
import test from "node:test";
import { footprint, partTransform, pieceById } from "../src/worldBuilder/document/layoutDocument.ts";
import { geoDefault, geographicDistrict } from "../src/worldBuilder/generation/geoDistrict.ts";
import { landSurvey } from "../src/worldBuilder/generation/landSurvey.ts";
import { waterfrontPlaces } from "../src/worldBuilder/generation/waterfrontPlaces.ts";

function roadDistance(point, {nodes, edges}) {
  const [x, z] = point;
  return Math.min(...edges.map(({a, b}) => {
    const [ax, az] = nodes[a], dx = nodes[b][0] - ax, dz = nodes[b][1] - az;
    const t = Math.min(1, Math.max(0, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)));
    return Math.hypot(x - ax - dx * t, z - az - dz * t);
  }));
}

test("waterfront businesses, civic entrances and original assets fit their blocks across distance scales and grades", () => {
  for (const scale of [.65, .8, .95]) for (const relief of ["Flat", "Hills", "Valley"]) {
    const {layout, graph} = geographicDistrict({...geoDefault, waterfront: true, scale, relief});
    const byId = new Map(layout.objects.map(item => [item.id, item]));
    const ground = landSurvey(layout.objects.filter(item => item.id.startsWith("geo-ground-")));
    for (const [id, {name}] of Object.entries(waterfrontPlaces)) {
      const site = byId.get(id);
      assert.equal(site?.name, name);
      if (id === "geo-block-2-landmark" || id === "waterfront-big-e") continue;
      for (const corner of footprint(site)) assert.ok(roadDistance(corner, graph) >= 9, id + " touches the sidewalk");
      const [x,,z] = site.position, yaw = site.yaw * Math.PI / 180;
      const entrance = [x + Math.sin(yaw) * site.size[2] / 2, z + Math.cos(yaw) * site.size[2] / 2];
      assert.ok(Math.abs(roadDistance(entrance, graph) - 9.7) < .01, id + " faces away from the curb");
    }
    for (const item of layout.objects.filter(o => o.id.startsWith("waterfront-") && (o.piece.startsWith("stage-") || o.piece === "street-tree"))) {
      if (item.id === "waterfront-big-e-entrance") continue;
      const [x,y,z] = item.position, offset = item.piece === "street-tree" ? .39 : 0;
      assert.ok(Math.abs(y - ground(x,z) - offset) < .002, item.id + " is off its support");
    }
    const gardenTrees = layout.objects.filter(o => o.id.startsWith("waterfront-gardens-tree-"));
    assert.equal(gardenTrees.length, 4);
    assert.ok(gardenTrees.every(o => o.piece === "street-tree" && o.solid && o.parts[0].size[0] < .1));
    const ship = byId.get("waterfront-big-e"), viewer = byId.get("waterfront-big-e-entrance");
    assert.equal(ship.piece, "big-e-docked");
    assert.deepEqual(ship.size, pieceById(ship.piece).size);
    assert.ok(ship.size[2] > 300);
    assert.equal(viewer.piece, "stage-prop-23");
    const quay = byId.get("geo-walk");
    assert.ok(Math.abs(viewer.position[0] - quay.position[0]) < quay.size[0] / 2);
    assert.ok(ship.position[0] + ship.size[0] / 2 < quay.position[0] - quay.size[0] / 2);
    assert.equal(byId.get("waterfront-fire-hydrant").piece, "stage-prop-152");
    for (const id of ["waterfront-fuel-pump-1", "waterfront-fuel-pump-2"]) {
      const pump = byId.get(id);
      assert.equal(pump.piece, "stage-prop-41");
      assert.deepEqual(pump.parts, pieceById(pump.piece).parts);
    }
    assert.ok(byId.get("waterfront-harbor-tower").size[1] >= 80);
    assert.ok(byId.get("geo-block-3-landmark").size[1] > 100);
  }
});

test("the gas station keeps car-height clearance in the drive-through bays under its canopy", () => {
  const {layout} = geographicDistrict({...geoDefault, waterfront: true});
  const station = layout.objects.find(o => o.id === "waterfront-fuel");
  const obstacles = layout.objects.filter(o => o.id.startsWith(station.id)).flatMap(o =>
    o.parts.filter(part => part.solid !== false).map(part => partTransform(o,part)));
  const ground = landSurvey(layout.objects.filter(item => item.id.startsWith("geo-ground-")));
  for (const sign of [-1, 1]) {
    // Sweep the middle and two outside aisles on each side of both pumps.
    const pump = layout.objects.find(o => o.id === "waterfront-fuel-pump-" + (sign < 0 ? 1 : 2));
    for (const side of [-1, 1]) for (let dz = -1; dz <= 10; dz += .5) {
      const x = pump.position[0] + side * 3.1, z = pump.position[2] + dz, y = ground(x,z);
      for (const {position:p, size:s} of obstacles) assert.ok(
        Math.abs(p[0] - x) > s[0] / 2 + 1 || Math.abs(p[2] - z) > s[2] / 2 + 2.2 ||
        p[1] - s[1] / 2 > y + 2.1 || p[1] + s[1] / 2 < y + .10,
        "drive-through path obstructed at " + [x,z]);
    }
  }
});
