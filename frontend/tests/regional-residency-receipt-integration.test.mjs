import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { JSDOM } from "jsdom";
import { createServer } from "vite";
import { createRegionalResidency } from "../src/world/regionalResidency.ts";

const flush = () => new Promise(resolve => setImmediate(resolve));
const WEST = "u4-west", EAST = "u4-east";

test("two readers keep shared placement leases through real readiness receipts", async () => {
  const fixture = JSON.parse(await readFile(new URL("./fixtures/regional-contract.json", import.meta.url), "utf8"));
  const map = { ...fixture, map_revision: "two-reader-receipts", combat_world_id: 7, chunks: [] };
  const scope = { world_id: 7, map_revision: map.map_revision,
    source_hash: fixture.regional_manifest.source_hash,
    collision_index_digest: "c".repeat(64), epoch: "two-reader-epoch" };
  const dom = new JSDOM("", { url: "http://localhost/" }), previous = new Map();
  let vite, client;
  for (const [name, value] of Object.entries({ window: dom.window, document: dom.window.document,
    localStorage: dom.window.localStorage })) {
    previous.set(name, Object.getOwnPropertyDescriptor(globalThis, name));
    Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });
  }
  const sent = [], immutable = {}, released = [], leases = new Map();
  const setup = reader => createRegionalResidency({ manifest: fixture.regional_manifest,
    options: { releaseDelayMs: 0 }, prepare: async sector => {
      const wanted = new Set([...sector.object_ids, ...sector.dependencies]);
      const placement = sector.id === WEST ? "u4-road-west" : "u4-road-east";
      leases.set(placement, (leases.get(placement) ?? 0) + 1);
      return { objects: fixture.authored_layout.objects.filter(object => wanted.has(object.id)),
        resources: new Map([[placement, immutable]]), release: () => {
          released.push(`${reader}:${sector.id}`);
          leases.set(placement, leases.get(placement) - 1);
        } };
    } });
  const first = setup("first"), second = setup("second");
  const update = (controller, x, required, now) => controller.update({ position: [x, 6, 0], required }, now);
  const publish = controller => {
    controller.presented(controller.snapshot().mountToken);
    const publication = controller.nextPublication();
    assert(publication);
    return publication;
  };
  try {
    vite = await createServer({ configFile: false, root: new URL("..", import.meta.url).pathname,
      mode: "staging", appType: "custom", logLevel: "error",
      optimizeDeps: { noDiscovery: true, include: [] }, server: { middlewareMode: true, hmr: false, ws: false } });
    client = await vite.ssrLoadModule("/src/net/regionalStreamClient.ts");
    const { useWorldStore: world } = await vite.ssrLoadModule("/src/store/world/worldStore.ts");
    const { useNetworkStore: network } = await vite.ssrLoadModule("/src/store/session/networkStore.ts");
    world.getState().setMap(map);
    network.setState({ connected: true, room_id: scope.world_id });
    const connect = ready => {
      client.setRegionalConnection({ readyState: 1, send: data => sent.push(JSON.parse(data)) });
      client.receiveRegionalState({ ...scope, accepted_seq: 0, ready, required: ready, held: false });
    };
    const receipt = (packet, ready = packet.ready.map(item => item.id), collisionIndexDigest = scope.collision_index_digest) => client.receiveRegionalReceipt({
      ...scope, collision_index_digest: collisionIndexDigest,
      request_epoch: scope.epoch, seq: packet.seq, accepted_seq: packet.seq,
      ready, required: ready, held: false, ok: true,
    });
    const transmit = async (controller, publication) => {
      const response = client.reportRegionalReady(scope, publication.ready.map(sector => sector.id));
      const packet = sent.at(-1);
      assert.equal(packet.type, "regional_ready");
      assert.equal(packet.collision_index_digest, scope.collision_index_digest,
        "opt-in release payload carries the accepted collision-index identity");
      receipt(packet);
      const accepted = await response;
      assert.equal(controller.acknowledge(publication.seq, accepted.ready), true);
      return packet;
    };

    connect([]);
    update(first, -80, [WEST], 0); update(second, -80, [WEST], 0);
    await flush(); await flush();
    await transmit(first, publish(first));
    client.setRegionalConnection(null); connect([]);
    await transmit(second, publish(second));
    assert.equal(leases.get("u4-road-west"), 2);

    update(first, 80, [EAST], 100); await flush();
    const lost = publish(first);
    const failed = client.reportRegionalReady(scope, [EAST]);
    client.setRegionalConnection(null);
    await assert.rejects(failed, /world changed/);
    first.publicationFailed(lost.seq, "receipt transport closed");
    assert.equal(leases.get("u4-road-west"), 2);
    assert.equal(leases.get("u4-road-east"), 1);

    connect([WEST]);
    const replacement = publish(first);
    await transmit(first, replacement);
    assert.deepEqual(released, [`first:${WEST}`]);
    assert.equal(leases.get("u4-road-west"), 1);
    first.dispose();
    assert.deepEqual(released, [`first:${WEST}`, `first:${EAST}`]);

    client.setRegionalConnection(null); connect([WEST]);
    update(second, 80, [EAST], 6000); await flush();
    const transition = publish(second);
    const accepted = client.reportRegionalReady(scope, [EAST]);
    const packet = sent.at(-1);
    receipt(packet, [EAST], "d".repeat(64));
    await Promise.resolve();
    assert.equal(leases.get("u4-road-west"), 1,
      "a receipt from a different collision release cannot release final support");
    receipt(packet, [WEST]);
    await Promise.resolve();
    assert.equal(leases.get("u4-road-west"), 1, "mismatched receipt cannot release final support");
    receipt(packet);
    assert.equal(second.acknowledge(transition.seq, (await accepted).ready), true);
    assert.equal(leases.get("u4-road-west"), 0);
    assert.equal(second.snapshot().residentResources.get("u4-road-east"), immutable);
    second.dispose();
    assert.deepEqual(released,
      [`first:${WEST}`, `first:${EAST}`, `second:${WEST}`, `second:${EAST}`]);
  } finally {
    first.dispose(); second.dispose();
    client?.setRegionalConnection(null);
    await vite?.close();
    for (const [name, descriptor] of previous) {
      if (descriptor) Object.defineProperty(globalThis, name, descriptor); else delete globalThis[name];
    }
    dom.window.close();
  }
});
