import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { decodeUriView, freshUriHandoff, keyTossPosition, uriAction, uriConversationLine } from "../src/game/hub/uriPrologueModel.ts";

const loan = { id: "uri-loan-a", vehicle_id: "camaro", lender: "uri", issued_at: 100, active: true, provenance: "shop_demonstrator" };
const handoff = { id: "uri-loan-a", player_id: "me", started_at: 100, expires_at: 102, from: [0, 1.25, 0], to: [2, 1.1, 0] };
const uri = (extra = {}) => ({ id: "borrowed_keys.uri", career_id: "career-a", world_id: 4, revision: "harbor-r1", sequence: 1, server_now: 100,
  stage: "meet", npc: { id: "uri", position: [0, 0, 0], yaw: 90, busy: false, owned: false, available_at: 0 }, loan: null, handoff: null, ...extra });

test("Uri views keep loans attached to the correct career and admitted world", () => {
  assert(decodeUriView(uri(), 4, "career-a"));
  for (const bad of [uri({ career_id: "other" }), uri({ world_id: 8 }), uri({ stage: "loaned" }), uri({ loan: { ...loan, lender: "client" } }), uri({ handoff: { ...handoff, to: [2, NaN, 0] } })]) {
    assert.equal(decodeUriView(bad, 4, "career-a"), null);
  }
  assert.equal(uriAction(uri({ stage: "legacy", npc: { ...uri().npc, owned: true } })).action, "uri_cancel");
  assert.equal(uriAction(uri({ stage: "loaned", loan }), true).action, "skip", "continuing the confirmed handoff is presentation only");
  assert.equal(uriConversationLine("finished"), "uri.finished.001");
});

test("key tossing requires a newly observed confirmed handoff and uses server hand heights", () => {
  const confirmed = uri({ stage: "loaned", loan, handoff, sequence: 2 });
  assert.equal(freshUriHandoff(null, confirmed), false, "reconnect baselines a saved loan without replaying the toss");
  assert.equal(freshUriHandoff(uri(), confirmed), true);
  assert.equal(freshUriHandoff(confirmed, confirmed), false);
  assert.equal(freshUriHandoff(uri(), { ...confirmed, server_now: 103 }), false);
  assert.equal(freshUriHandoff(uri(), { ...confirmed, career_id: "other" }), false);
  assert.equal(freshUriHandoff(uri(), { ...confirmed, revision: "new-map" }), false);
  assert.deepEqual(keyTossPosition(handoff.from, handoff.to, 0), handoff.from);
  const caught = keyTossPosition(handoff.from, handoff.to, 1);
  assert(Math.abs(caught[1] - handoff.to[1]) < 1e-10);
  assert.equal(caught[0], handoff.to[0]);
  assert(keyTossPosition(handoff.from, handoff.to, .5)[1] < 1.95, "the server's shoulder height is not added a second time");
});

test("every Uri line has a real generated take, pinned source text and explicit synthetic provenance", () => {
  const catalogBytes = readFileSync(new URL("../../packages/dialogue-catalog/uri-prologue.v1.json", import.meta.url));
  const catalog = JSON.parse(catalogBytes);
  const provenance = JSON.parse(readFileSync(new URL("../../packages/dialogue-catalog/uri-voice-provenance.v1.json", import.meta.url)));
  assert.equal(provenance.identityReference, null);
  assert.equal(provenance.runtime["kokoro-onnx"], "0.4.9");
  assert.equal(provenance.textSha256, createHash("sha256").update(catalogBytes).digest("hex"));
  assert.deepEqual(provenance.takes.map(take => take.lineId).sort(), catalog.lines.map(line => line.id).sort());
  for (const take of provenance.takes) {
    const bytes = readFileSync(new URL(`../src/game/dialogue/takes/${take.file}`, import.meta.url));
    assert.equal(bytes.length, take.bytes);
    assert(bytes.length > 10000, "not an absent asset or Git LFS pointer");
    assert.equal(createHash("sha256").update(bytes).digest("hex"), take.sha256);
    assert(take.durationSeconds > 1 && take.durationSeconds < 15);
  }
});

test("confirmed Uri presentation is deduplicated, skippable and separate from Inez progress", async () => {
  const { createServer } = await import("vite");
  const vite = await createServer({ server: { middlewareMode: true, hmr: false, ws: false }, appType: "custom", logLevel: "error", optimizeDeps: { noDiscovery: true, include: [] } });
  try {
    const store = await vite.ssrLoadModule("/src/game/hub/uriPrologueStore.ts");
    const { useNetworkStore } = await vite.ssrLoadModule("/src/store/session/networkStore.ts");
    const { useHubQuestStore } = await vite.ssrLoadModule("/src/game/hub/hubQuestStore.ts");
    const { useHubStore, receiveWalkingVehicles, supportsHubWalking } = await vite.ssrLoadModule("/src/game/hub/hubStore.ts");
    const original = { stage: "complete", cash: 500, receipt: "retained-delivery" };
    useHubQuestStore.setState({ view: original });
    useNetworkStore.setState({ playerId: "me", room_id: 4 });
    store.receiveUri(uri(), 4, "career-a");
    assert.equal(store.useUriStore.getState().line, null);
    store.receiveUri(uri({ sequence: 2, npc: { ...uri().npc, owned: true, busy: true, available_at: 115 } }), 4, "career-a");
    assert.equal(store.useUriStore.getState().line.lineId, "uri.offer.001");
    const granted = uri({ sequence: 3, stage: "loaned", loan, handoff });
    store.receiveUri(granted, 4, "career-a");
    const started = store.useUriStore.getState().toss.startedAt;
    assert.equal(store.useUriStore.getState().line.lineId, "uri.loan.001");
    store.receiveUri(granted, 4, "career-a");
    assert.equal(store.useUriStore.getState().toss.startedAt, started);
    store.skipUriPresentation();
    assert.equal(store.useUriStore.getState().line, null);
    assert.equal(store.useUriStore.getState().toss, null);
    assert.equal(store.useUriStore.getState().view.loan.id, loan.id, "skipping cannot revoke or regrant the loan");
    assert.equal(useHubQuestStore.getState().view, original, "Uri cannot reset an existing Inez receipt or AvenBits balance");
    store.resetUri(); store.receiveUri(granted, 4, "career-a");
    assert.equal(store.useUriStore.getState().toss, null, "restoration does not replay the handoff");
    store.receiveUri(uri({ sequence: 20, career_id: "other" }), 4, "career-a");
    assert.equal(store.useUriStore.getState().view.loan.id, loan.id);
    store.resetUri(); store.receiveUri(uri(), 4, "career-a");
    store.receiveUri({ ...granted, server_now: 103 }, 4, "career-a");
    assert.equal(store.useUriStore.getState().toss, null, "a delayed response never rewinds a finished shared gesture");
    assert.equal(store.useUriStore.getState().line.lineId, "uri.loan.001", "a newly confirmed loan still has its personal receipt caption");
    store.resetUri(); store.receiveUri(uri(), 4, "career-a");
    store.receiveUri({ ...granted, server_now: 101 }, 4, "career-a");
    assert(store.useUriStore.getState().toss.startedAt <= performance.now() - 950, "a late live event joins its shared progress instead of restarting the toss");
    store.receiveUri({ ...granted, revision: "harbor-r2", sequence: 4, handoff: null }, 4, "career-a");
    assert.equal(store.useUriStore.getState().toss, null, "a map replacement discards old key coordinates");
    assert.equal(store.useUriStore.getState().line, null, "a map replacement cannot carry old speech into the new scene");
    receiveWalkingVehicles(undefined);
    assert(supportsHubWalking("brz")); assert(!supportsHubWalking("camaro"));
    receiveWalkingVehicles(["brz", "camaro", "skyline34"]);
    assert(supportsHubWalking("camaro")); assert(!supportsHubWalking("tank"));
    receiveWalkingVehicles(["brz", { id: "tank" }]);
    assert.deepEqual(useHubStore.getState().walkingVehicles, [], "malformed advertised capabilities fail closed");
  } finally { await vite.close(); }
});
