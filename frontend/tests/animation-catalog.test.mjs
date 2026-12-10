import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { loadAnimationCatalog } from "../scripts/audit-animation-catalog.mjs";
import { CITY_DRIVING_TAKES, cockpitTakesForWheel } from "../src/game/characters/cockpitEmotes.ts";
import { EVERYDAY_EMOTES } from "../src/game/characters/everydayEmotes.ts";
import { sampleCityDriving } from "../src/game/preview/cityDrivingMotion.ts";

const { buildAnimationCatalog, validateAnimationCatalog, auditAnimationCatalog, formatAnimationCatalogMarkdown } = await loadAnimationCatalog();
const revision = { commit: "fixture", workingTree: "unknown" };

test("source catalog preserves bag variants, static poses and separate contextual playback", () => {
  const catalog = buildAnimationCatalog();
  assert.deepEqual(validateAnimationCatalog(catalog), []);
  const report = auditAnimationCatalog(catalog, revision);
  // The base catalog is stable; the human movement controller may add
  // explicit, tested swim/climb motion clips without invalidating its inventory.
  const movementClips = ["hub-tread","hub-swim","hub-climb","hub-hang","hub-shimmy","hub-corner",
    "hub-wallRunL","hub-wallRunR","hub-wallKickL","hub-wallKickR","hub-ledgeLeapL","hub-ledgeLeapR",
    "hub-wallHold","hub-downClimb","hub-releaseGrip","hub-heavyLand",
    "hub-backWalk","hub-vault","hub-vaultLowFar","hub-vaultHighNear","hub-vaultHighFar",
    "hub-jumpTakeoff","hub-jumpRise","hub-jumpApex","hub-jumpFall","hub-jumpLand","hub-runningJump","hub-pullUp","hub-dead"];
  const installed = movementClips.filter(id => catalog.records.some(record => record.id === id));
  assert.equal(report.counts.records, 373 + installed.length + 12 + 6 + 2 + 3);
  for (const id of ["hub-handshake", "hub-highFive", "hub-fistBump"])
    assert.equal(catalog.records.find(record => record.id === id)?.kind, "hub-motion");
  assert.equal(report.counts.uniqueIds, report.counts.records);
  assert.deepEqual(report.counts.standingViews, { withoutBag: 221, withBag: 128, union: 223 });
  assert.equal(report.counts.poseSequenceEligibleMotions, 195);
  const breathing = catalog.records.find(entry => entry.id === "001");
  assert.equal(breathing.authored.length, 2);
  assert.notDeepEqual(breathing.authored[0].emote.keys, breathing.authored[1].emote.keys, "bag adaptation must not be lost by ID deduplication");
  const held = catalog.records.find(entry => entry.id === "pose-hand-on-hip");
  assert.equal(held.playback.repetition, "held");
  assert.deepEqual(held.authored[0].emote.keys[0][1], held.authored[0].emote.keys[1][1]);
  const mirror = catalog.records.find(entry => entry.id === "mirror-lipstick");
  assert.deepEqual(mirror.authored, [], "do not invent a mirror fit for the audit");
  assert.equal(mirror.durationSeconds, null);
  assert.equal(catalog.records.find(entry => entry.id === "051").playback.layerReview, "unknown", "Expressions are not automatically additive overlays");
  assert.equal(catalog.records.filter(entry => entry.provenance.origin === "imported-static-bvh").length, 117);
  assert.ok(catalog.records.every(entry => entry.playback.rigFitReview === "not-audited" && entry.provenance.licenseReview === "not-audited"));
});

test("everyday gestures resolve through Roadside and the two pickup states share their authored keys", () => {
  const { records, references } = buildAnimationCatalog();
  const get = id => records.find(record => record.id === id);
  assert.equal(EVERYDAY_EMOTES.length, 12);
  for (const { id } of EVERYDAY_EMOTES) {
    assert.deepEqual(get(id).collections, ["Roadside"]);
    assert.deepEqual(get(id).contexts, ["standing-without-bag", "standing-with-bag"]);
    const carrying = get(id).authored.find(item => item.context === "standing-with-bag").emote;
    assert.ok(carrying.keys.every(([,pose]) => pose.fingerCurls?.l?.length === 5 && !pose.leftHand && !pose.leftPalm));
    assert.ok(get(id).finder.actions.length);
    assert.ok(references.some(ref => ref.targetId === id && ref.relation === "pose-sequence-motion"));
  }
  for (const [id, hub] of [["hail-cab", "hub-hailCab"], ["pickup-thanks", "hub-pickupThanks"]]) {
    assert.deepEqual(get(hub).authored[0].emote.keys, get(id).authored[0].emote.keys);
  }
});

test("city driving takes use a fitted driving set and return to a neutral grip and pedals", () => {
  const { records } = buildAnimationCatalog();
  assert.equal(CITY_DRIVING_TAKES.length, 6);
  for (const { id } of CITY_DRIVING_TAKES) {
    assert.ok(records.find(take => take.id === id).requirements.includes("driving-set"));
    assert.ok(!cockpitTakesForWheel(true, false).some(take => take.id === id));
    assert.ok(cockpitTakesForWheel(true, true).some(take => take.id === id));
    let peak = 0;
    for (let n = 0; n <= 120; n++) {
      const pose = sampleCityDriving(id, n / 120);
      const values = Object.values(pose);
      assert.ok(values.every(Number.isFinite));
      if (!n || n === 120) assert.ok(values.every(v => v === 0));
      for (const v of [pose.brake, pose.brakeFoot, pose.throttle, pose.clutch, pose.gesture]) assert.ok(v >= 0 && v <= 1);
      assert.equal(pose.throttle * pose.brakeFoot, 0);
      if (pose.brake) assert.equal(pose.brakeFoot, 1);
      peak = Math.max(peak, ...values.map(Math.abs));
    }
    assert.ok(peak > .5);
  }
  assert.equal(sampleCityDriving("drive-check-left", .5).lookYaw, -sampleCityDriving("drive-check-right", .5).lookYaw);
  assert.equal(sampleCityDriving("drive-passenger", .5, -1).lookYaw, -sampleCityDriving("drive-passenger", .5, 1).lookYaw);
  assert.equal(sampleCityDriving("drive-honk", .5), undefined);
});

test("facial gestures are searchable, playable with either loadout and eligible for pose sequences", () => {
  const { records, references } = buildAnimationCatalog();
  for (const id of ["201", "202", "203", "204", "205", "206"]) {
    const entry = records.find(record => record.id === id);
    assert.deepEqual(entry.collections, ["Expressions"]);
    assert.deepEqual(entry.contexts, ["standing-without-bag", "standing-with-bag"]);
    assert.ok(entry.finder.actions.length > 0);
    assert.ok(references.some(ref => ref.targetId === id && ref.relation === "pose-sequence-motion"));
    assert.ok(entry.authored.every(variant => variant.emote.thumbnail === "face"));
  }
});

test("validation exposes duplicate IDs and source contexts instead of silently overwriting", () => {
  const catalog = structuredClone(buildAnimationCatalog());
  const first = catalog.records[0];
  catalog.records.push({ ...first });
  first.authored.push(first.authored[0]);
  const codes = validateAnimationCatalog(catalog).map(issue => issue.code);
  assert.ok(codes.includes("duplicate-identity"));
  assert.ok(codes.includes("duplicate-variant"));
});

test("identical collection aliases are valid but conflicting definitions are reported", () => {
  const catalog = structuredClone(buildAnimationCatalog());
  const entry = catalog.records.find(item => item.id === "010");
  const alias = structuredClone(entry.authored[0]);
  alias.sourceGroup = "Collection alias";
  entry.authored.push(alias);
  entry.collections.push(alias.sourceGroup);
  assert.deepEqual(validateAnimationCatalog(catalog), []);
  alias.emote.duration += 1;
  assert.ok(validateAnimationCatalog(catalog).some(issue => issue.code === "conflicting-variant"));
});

test("sequence eligibility follows the no-bag source instead of another context's adaptation", () => {
  const catalog = structuredClone(buildAnimationCatalog());
  const entry = catalog.records.find(item => item.id === "001");
  const bag = entry.authored.find(variant => variant.context === "standing-with-bag");
  bag.emote = structuredClone(bag.emote);
  bag.emote.prop = "phone";
  assert.deepEqual(validateAnimationCatalog(catalog), []);
  catalog.references.push({ owner: "test", targetId: "bag-lift", relation: "pose-sequence-motion" });
  assert.ok(validateAnimationCatalog(catalog).some(issue => issue.code === "sequence-context"));
});

test("validation catches dangling references, prop misuse, invalid durations and authored keys", () => {
  const catalog = structuredClone(buildAnimationCatalog());
  const entry = catalog.records.find(item => item.id === "010");
  const emote = entry.authored[0].emote;
  emote.id = "wrong-id";
  emote.duration = NaN;
  emote.prop = "unknown-tool";
  emote.keys = [[0.7, { torso: [Infinity, 0, 0] }], [0.2, {}], [1.1, {}]];
  catalog.records.find(item => item.id === "002").authored[0].emote.keys = [[0, { prop: { offset: [0, 0, 0] } }]];
  catalog.references.push({ owner: "test", targetId: "missing", relation: "personality" });
  catalog.references.push({ owner: "test", targetId: "010", relation: "pose-sequence-motion" });
  catalog.references.push({ owner: "test", targetId: "pose-neutral", relation: "personality" });
  catalog.references.push({ owner: "010", targetId: "mirror-lipstick", relation: "mirror-template" });
  catalog.references.push({ owner: "missing", targetId: "pose-neutral", relation: "stance-pose" });
  const codes = new Set(validateAnimationCatalog(catalog).map(issue => issue.code));
  for (const code of ["variant-identity", "invalid-duration", "unknown-prop", "non-finite-pose", "unordered-keys", "invalid-key-time", "undeclared-prop", "dangling-reference", "sequence-prop", "reference-kind", "reference-context", "reference-owner", "dangling-owner"]) assert.ok(codes.has(code), code);
});

test("audit counts and Markdown are deterministic and state their evidence limits", () => {
  const first = auditAnimationCatalog(buildAnimationCatalog(), revision);
  assert.deepEqual(auditAnimationCatalog(buildAnimationCatalog(), revision), first);
  const markdown = formatAnimationCatalogMarkdown(first);
  assert.match(markdown, /Revision: fixture \(unknown\)/);
  assert.match(markdown, /no rendered or device measurements/);
  assert.match(markdown, /NPC-specific/);
  assert.match(markdown, /Dialogue\/voice/);
});

test("CLI reports the actual revision and supports machine-readable inventory without a server", () => {
  const script = fileURLToPath(new URL("../scripts/audit-animation-catalog.mjs", import.meta.url));
  const output = execFileSync(process.execPath, [script], { encoding: "utf8" });
  const report = JSON.parse(output);
  assert.match(report.revision.commit, /^[a-f0-9]{40}$/);
  assert.ok(["clean", "modified"].includes(report.revision.workingTree));
  assert.equal(report.validation.passed, true);
  assert.equal(report.counts.uniqueIds, buildAnimationCatalog().records.length);
});
