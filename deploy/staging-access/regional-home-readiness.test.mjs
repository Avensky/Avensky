import assert from "node:assert/strict";
import test from "node:test";
import { assess, inspect, normalArrival } from "./regional-home-readiness.mjs";
import { binary, withDrivers } from "./driver-fixture.mjs";

const collision = "a".repeat(64), mapRevision = "b".repeat(64);
const expected = { collision, map: mapRevision };
function positive() {
  return [["logan_home", "residence-logan-home-bay"], ["imperial_beach", "residence-imperial-beach-bay"]].map(([id, bay], n) => ({
    ownSite: id, identity: { map: "binational_practice", world_id: 18, main_world_id: 18, map_revision: mapRevision,
      native: { collision_sha256: collision, halted: false, source: "fixture" }, profile_id: "tester-" + n, career_id: "career-" + n },
    parking: { world_id: 18, revision: mapRevision, residence_id: id, bay: { id: bay },
      residences: [{ id, installed: true, reserved: true }], return_ready: true, return_reason: null }, crossDenied: true,
  }));
}

test("requires both exact revisions, separate admissions, protected native returns and exclusive testers", () => {
  assert.equal(assess(positive(), expected).passed, true);
  for (const mutate of [
    x => x[0].identity.native = null, x => x[0].identity.native.collision_sha256 = mapRevision,
    x => x[0].identity.native.source = "different", x => delete x[0].identity.native.source,
    x => x[0].parking.residences.push({id:"imperial_beach",reserved:true}),
    x => x[0].identity.map_revision = collision, x => x[0].identity.native.halted = true,
    x => x[0].identity.world_id = 19, x => x[0].identity.main_world_id = null,
    x => x[1].identity.profile_id = x[0].identity.profile_id, x => x[1].identity.career_id = x[0].identity.career_id,
    x => x[0].parking = null, x => x[0].parking.residences = undefined,
    x => x[0].parking.revision = collision, x => x[0].parking.bay.id = "regular-public-bay",
    x => x[0].parking.return_ready = false, x => x[1].parking.residences[0].reserved = false,
    x => x[1].parking.residences[0].installed = false, x => x[1].crossDenied = false,
  ]) {
    const pair = positive(); mutate(pair); assert.equal(assess(pair, expected).passed, false, String(mutate));
  }
  assert.throws(() => assess(positive(), {map:"",collision}));
  assert.throws(() => assess([positive()[0], positive()[0]], expected));
  assert.doesNotMatch(JSON.stringify(assess(positive(), expected)), /tester-0|career-0|tester-1|career-1/);
});

test("two invited BRZ drivers read the real canonical runtime; dry-land package cannot claim either home", {
  skip: !binary && "Set AVENSKY_TEST_GAME_BIN to the staging-capable game server", timeout: 100000,
}, () => withDrivers(async connect => {
  const a = await connect("InstallationTesterA", "male"), b = await connect("InstallationTesterB", "female");
  const aworld = await normalArrival(a), bworld = await normalArrival(b);
  assert.equal(aworld,bworld);
  const records = await Promise.all([inspect(a,aworld,"logan_home"), inspect(b,bworld,"imperial_beach")]);
  const release = records[0].identity;
  for (const {identity, parking} of records) {
    assert.equal(identity.native.source,"bundled_strand");
    assert.equal(identity.native.collision_sha256,"5d333d74680c6f83a9ecbd014784b0eaf4c790a654104231b30e555f9b8b4403");
    assert.equal(identity.native.reviewed_cells,351); assert.equal(identity.native.halted,false);
    assert.equal(identity.map_revision,release.map_revision);
    assert.notEqual(parking?.return_ready, true);
  }
  const report = assess(records,{collision:release.native.collision_sha256,map:release.map_revision});
  assert.equal(report.distinct_profiles_and_careers,true);
  assert.equal(report.passed,false);
  const refusals = [];
  for (const driver of [a, b]) {
    for (const residence_id of ["logan_home", "imperial_beach"]) {
      const result = await driver.request("parking_get", { world_id: aworld, residence_id });
      assert.equal(result.ok, false);
      assert.match(result.message, /configured main world|does not own that residence/i);
      assert.equal(result.data?.parking, undefined);
      refusals.push(result.message);
    }
  }
  console.log(JSON.stringify({ loader: release.native.source, collision: release.native.collision_sha256,
    map_revision: release.map_revision, reviewed_cells: release.native.reviewed_cells, refusals }));
}));
