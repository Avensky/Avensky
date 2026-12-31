import assert from "node:assert/strict";
import { createRegionalByteTransport } from "../../src/world/regionalByteTransport.ts";
import { regionalAssetsForObjects, regionalSourceHash, validateRegionalManifestStructure } from "../../src/world/regionalManifest.ts";
import { createRegionalPayloadTransport } from "../../src/world/regionalPayloadTransport.ts";
import { createRegionalResidency } from "../../src/world/regionalResidency.ts";

const binding = ({ world_id, map_revision, source_hash, collision_index_digest, epoch }) =>
  ({ world_id, map_revision, source_hash, collision_index_digest, epoch });

/** Live protocol/physics harness, with the production byte verifier and sector
 * residency controller. The presented flag is an explicit structural boundary:
 * this Node process does not claim a browser GLB decode or a rendered frame.
 * The companion Chromium route capture owns actual model preparation/draws. */
export function regionalDriverSession(driver, map, gateway, cache, options = {}) {
  const state = driver.latest.get("regional_state");
  assert.equal(state?.world_id, map.combat_world_id);
  const scope = binding(state), reports = [], verifiedModels = new Set();
  const bytes = createRegionalByteTransport({ cache, fetch: gateway.fetch, resolveUrl: gateway.resolveUrl });
  const transport = createRegionalPayloadTransport({ bytes });
  let verified;
  const controller = createRegionalResidency({ manifest: map.regional_manifest,
    prepare: async (sector, signal) => {
      verified ??= (async () => {
        validateRegionalManifestStructure(map);
        assert.equal(await regionalSourceHash(map), map.regional_manifest.source_hash);
      })().catch(error => { verified = undefined; throw error; });
      await verified;
      signal.throwIfAborted();
      const objects = await transport.load(map, sector, signal);
      if (options.verifyModelBytes) for (const dependency of regionalAssetsForObjects(map, objects)) {
        await bytes.load(dependency, signal);
        signal.throwIfAborted();
        verifiedModels.add(dependency.sha256);
      }
      return objects;
    },
    options: { loadTimeoutMs: 1000, maxAttempts: 3, ...options.residency },
  });
  let current = state, pending = null, sequence = 0, failure = null, previous = null, alive = true;
  const unsubscribe = driver.subscribe(packet => {
    if (!["regional_state", "regional_receipt"].includes(packet.type) ||
        JSON.stringify(binding(packet)) !== JSON.stringify(scope)) return;
    if (packet.type === "regional_state") current = packet;
    else if (pending && packet.request_epoch === scope.epoch && packet.seq === pending.wire) {
      current = packet;
      if (!packet.ok || !controller.acknowledge(pending.local, packet.ready))
        failure = new Error(packet.message ?? "Readiness receipt disagrees with the current mounted set");
      pending = null;
    }
  });
  const session = {
    controller, transport, scope, reports, verifiedModels, presented: options.presented ?? true,
    step() {
      if (failure) throw failure;
      if (!alive) return;
      const snapshot = driver.latest.get("snapshot")?.data, car = driver.vehicle();
      if (!snapshot || !car) return;
      let velocity = previous?.velocity ?? [0, 0, 0];
      if (snapshot.tick !== previous?.tick) {
        const elapsed = previous ? snapshot.simulation_time_s - previous.time : 0;
        velocity = previous && elapsed > 0 && elapsed < 1
          ? car.position.map((value, axis) => (value - previous.position[axis]) / elapsed) : [0, 0, 0];
        if (Math.hypot(...velocity) > 160) velocity.fill(0);
        previous = { tick: snapshot.tick, time: snapshot.simulation_time_s, position: [...car.position], velocity };
      }
      controller.update({ position: car.position, velocity, required: current.required });
      if (session.presented) controller.presented(controller.snapshot().mountToken);
      if (pending) return;
      const publication = controller.nextPublication();
      if (!publication) return;
      const request = { type: "regional_ready", ...scope, seq: ++sequence, ready: publication.ready };
      pending = { wire: request.seq, local: publication.seq };
      reports.push(request);
      driver.send(request);
    },
    dispose() { alive = false; unsubscribe(); controller.dispose(); },
  };
  return session;
}
