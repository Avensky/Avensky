import test from "node:test";
import assert from "node:assert/strict";
import { residenceSites, homeReviewLink } from "../src/worldBuilder/generation/residenceSites.ts";

test("each Harbor Loop house opens its own garage and street in the residence preview", () => {
  const homes = Object.fromEntries(residenceSites.map(site => [site.id, site]));
  assert.deepEqual(Object.keys(homes).sort(), ["imperial_beach", "logan_home"]);
  assert.equal(homes.logan_home.residence.street, "Ocean View Boulevard");
  assert.equal(homes.imperial_beach.residence.street, "9th Street near Palm Avenue");
  assert.equal(homes.logan_home.residence.front, "south");
  assert.equal(homes.imperial_beach.residence.front, "east");
  for (const { id } of residenceSites) assert.equal(homeReviewLink(id), "/previews/harbor-homes.html#" + id);
});
