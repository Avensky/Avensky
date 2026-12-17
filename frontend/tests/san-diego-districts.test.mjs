import assert from "node:assert/strict";
import test from "node:test";
import { districtPlanningRules, sanDiegoDistricts } from "../src/worldBuilder/generation/sanDiegoDistricts.ts";

const places = new Map(sanDiegoDistricts.map(place => [place.name, place]));

test("regional pins have stable identifiers, locatable approaches and references", () => {
  assert.equal(new Set(sanDiegoDistricts.map(place => place.id)).size, sanDiegoDistricts.length);
  assert.equal(places.size, sanDiegoDistricts.length);
  for (const place of sanDiegoDistricts) {
    assert.match(place.id, /^sd-[a-z0-9-]+$/);
    assert.ok(place.lat > 32.53 && place.lat < 33.255, place.name);
    assert.ok(place.lon > -117.43 && place.lon < -116.92, place.name);
    assert.ok(place.approach.length && place.character.length && place.parent.length, place.name);
    assert.equal(new URL(place.source).protocol, "https:");
    const rule = districtPlanningRules[place.typology];
    assert.ok(rule.street && rule.frontage && rule.reserve && rule.source, place.name);
    assert.equal(new URL(rule.source).protocol, "https:");
  }
});

test("downtown neighborhoods, neighboring cities and district approaches are distinct", () => {
  const downtown = sanDiegoDistricts.filter(place => place.parent === "Downtown San Diego");
  assert.equal(downtown.length, 8);
  assert.equal(new Set(downtown.map(p => p.lat + "," + p.lon)).size, downtown.length);
  for (const place of downtown) assert.equal(place.kind, "neighborhood");
  for (const city of ["Imperial Beach", "Coronado", "National City", "Chula Vista", "Encinitas"]) {
    assert.equal(places.get(city).kind, "city");
    assert.equal(places.get(city).parent, "San Diego County");
  }

  assert.ok(places.get("Cortez Hill").lat > places.get("Gaslamp Quarter").lat);
  assert.ok(places.get("Marina").lon < places.get("East Village").lon);
  assert.ok(places.get("North Park").lon > places.get("Hillcrest").lon);
  assert.ok(places.get("Mission Valley").lat > places.get("Hillcrest").lat);
  assert.ok(places.get("Los Peñasquitos Canyon Preserve").lat < places.get("Rancho Peñasquitos").lat);
  assert.ok(places.get("Imperial Beach").lon < places.get("San Ysidro").lon);
  assert.ok(places.get("San Ysidro").lon < places.get("Otay Mesa").lon);
});

test("the twelve local map references retain their geographic relationship to their cities", () => {
  for (const name of ["North Park", "Hillcrest", "La Jolla", "El Cajon Boulevard", "Imperial Beach",
    "Ocean Beach", "Eastlake", "Chula Vista", "Convoy Street", "Camp Pendleton coast", "Encinitas", "East County"])
    assert.ok(places.has(name), name);
  assert.equal(places.get("Eastlake").parent,"Chula Vista");
  for (const name of ["El Cajon Boulevard", "Convoy Street"]) assert.equal(places.get(name).kind, "corridor");
  assert.equal(places.get("East County").kind, "region");
  assert.match(places.get("Camp Pendleton coast").approach, /Oceanside Harbor/);
});
