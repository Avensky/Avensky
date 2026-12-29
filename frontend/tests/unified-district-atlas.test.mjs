import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const atlas = JSON.parse(readFileSync(new URL("../src/worldBuilder/generation/unifiedDistrictAtlas.json", import.meta.url), "utf8"));

test("one-world district atlas has unique, reciprocal connections", () => {
  assert.equal(atlas.schema_version, 1);
  assert.equal(atlas.world_id, "binational_practice");
  assert.equal(atlas.release_state, "planning_only");
  const byId = new Map(atlas.districts.map(d => [d.id, d]));
  assert.equal(byId.size, atlas.districts.length, "district IDs cannot collide");
  for (const district of atlas.districts) {
    assert.ok(district.label && district.places.length, district.id + " needs a name and places");
    assert.ok(Number.isInteger(district.milestone) && district.milestone > 0);
    assert.ok(!district.connections.includes(district.id), "self-connection: " + district.id);
    assert.equal(new Set(district.connections).size, district.connections.length);
    for (const neighbor of district.connections) {
      assert.ok(byId.has(neighbor), district.id + " points to missing " + neighbor);
      assert.ok(byId.get(neighbor).connections.includes(district.id), "missing reverse link " + neighbor + " -> " + district.id);
    }
  }
});

test("first Bay Loop closes in the same world", () => {
  const route = atlas.first_vertical_slice.route;
  assert.equal(route[0], "barrio_logan");
  for (const id of ["downtown", "coronado_bridge", "coronado", "silver_strand", "imperial_beach", "south_bay_i5"]) {
    assert.ok(route.includes(id), id + " must stay on the surface loop");
  }
  assert.equal(route.at(-1), route[0]);
  const byId = new Map(atlas.districts.map(d => [d.id, d]));
  for (let i = 1; i < route.length; i++) {
    assert.ok(byId.get(route[i - 1]).connections.includes(route[i]),
      "missing driveable-plan link " + route[i - 1] + " -> " + route[i]);
  }
  assert.deepEqual([...new Set(route)], atlas.first_vertical_slice.district_ids);
});

test("all lake and multiplayer destinations are districts, never standalone world IDs", () => {
  const ids = new Set(atlas.districts.map(d => d.id));
  for (const id of ["san_diego_bay_ctf", "lake_aster", "highland", "lake_hodges",
      "lake_san_vicente", "lake_otay", "lake_el_capitan", "tijuana"]) assert.ok(ids.has(id));
  assert.ok(atlas.districts.find(d => d.id === "lake_aster").connections.includes("mountain_corridor"));
  assert.ok(atlas.districts.find(d => d.id === "highland").connections.includes("mountain_corridor"));
});

test("the planned public crossing stays in the first slice alongside the surface loop", () => {
  const slice = atlas.first_vertical_slice;
  const link = slice.underwater_highway;
  assert.equal(link.status, "planned");
  assert.equal(link.access, "public");
  assert.equal(link.bidirectional, true);
  assert.deepEqual(link.endpoints, ["imperial_beach", "downtown"]);
  for (const id of slice.district_ids) {
    assert.equal(atlas.districts.find(d => d.id === id)?.milestone, 1, id);
  }
});

test("the family garage starts in Logan and both residence IDs remain available", () => {
  const garages = JSON.parse(readFileSync(new URL("../src/worldBuilder/generation/unifiedGarageLocations.json", import.meta.url), "utf8"));
  assert.equal(garages.world_id, atlas.world_id);
  const starters = garages.locations.filter(g => g.role === "starter");
  assert.deepEqual(starters.map(g => g.id), ["logan_home"]);
  assert.equal(starters[0].id, atlas.first_vertical_slice.starter_garage_id);
  assert.equal(starters[0].starter_access, "shared_family");
  assert.equal(starters[0].district_id, atlas.first_vertical_slice.route[0]);
  assert.equal(starters[0].staging_marker, "residence-logan-home-bay");
  assert.equal(garages.locations.find(g => g.id === "imperial_beach")?.staging_marker, "residence-imperial-beach-bay");
  assert.equal(garages.policies.server_controls_spawn, true);
});
