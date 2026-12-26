import assert from "node:assert/strict";
import { setTimeout as pause } from "node:timers/promises";

// Exercise the real protocol and physics. No test-only placement or invented
// quest acknowledgement moves these actors into interaction range.
export function gameClient(socket) {
  const latest = new Map(), waiting = new Set(), listeners = new Set();
  let sequence = 0;
  socket.addEventListener("message", event => {
    if (typeof event.data !== "string") return;
    const packet = JSON.parse(event.data);
    latest.set(packet.type, packet);
    for (const listener of [...listeners]) listener(packet);
    for (const waiter of [...waiting]) if (waiter.predicate(packet)) {
      waiting.delete(waiter); clearTimeout(waiter.timer); waiter.resolve(packet);
    }
  });
  const wait = (predicate, milliseconds = 8000) => new Promise((resolve, reject) => {
    const waiter = { predicate, resolve, timer: setTimeout(() => {
      waiting.delete(waiter);
      const frame = latest.get("hub_actors");
      const actors = frame?.actors.map(actor => ({
        id: actor.id, grounded: actor.grounded, phase: actor.transition?.kind ?? "walking",
        start_tick: actor.transition?.start_tick, duration_ticks: actor.transition?.duration_ticks,
      }));
      reject(Error("Timed out waiting for a game protocol event; latest hub state: "
        + JSON.stringify({ tick: frame?.tick, actors })));
    }, milliseconds) };
    waiting.add(waiter);
  });
  const send = packet => socket.send(JSON.stringify(packet));
  const request = async (action, fields = {}) => {
    const request_id = "yard-" + ++sequence;
    const response = wait(packet => packet.type === "social_result" && packet.request_id === request_id);
    send({ type: "social_request", action, request_id, ...fields });
    return response;
  };
  const ok = async (action, fields) => {
    const response = await request(action, fields);
    assert.equal(response.ok, true, `${action}: ${response.message ?? "rejected"}`);
    return response.data;
  };
  const self = () => latest.get("welcome")?.player_id;
  const feet = () => latest.get("hub_actors")?.actors.find(actor => actor.id === self());
  const vehicle = () => latest.get("snapshot")?.data.entities.find(entity => entity.id === self());
  const walkTo = async (world, x, z) => {
    const deadline = Date.now() + 12000;
    try {
      while (Date.now() < deadline) {
        const actor = feet();
        assert(actor, "the walker is present in its real room snapshot");
        const dx = x - actor.feet[0], dz = z - actor.feet[2], distance = Math.hypot(dx, dz);
        if (distance < .38 && actor.grounded) return;
        send({ type: "hub_motion", world_id: world, x: dx / Math.max(1, distance), z: dz / Math.max(1, distance), run: distance > 1, jump: 0 });
        await pause(75);
      }
      assert.fail(`Walking route blocked at ${JSON.stringify(feet()?.feet)} toward ${JSON.stringify([x, z])}`);
    } finally { send({ type: "hub_motion", world_id: world, x: 0, z: 0, run: false, jump: 0 }); }
  };
  return { latest, wait, send, request, ok, self, feet, vehicle, walkTo,
    subscribe(listener) { listeners.add(listener); return () => listeners.delete(listener); },
    close() {
    listeners.clear();
    for (const waiter of waiting) clearTimeout(waiter.timer);
    waiting.clear();
    if (socket.readyState === WebSocket.CLOSED) return;
    const closed = new Promise(resolve => socket.addEventListener("close", resolve, { once: true }));
    socket.close();
    return closed;
  } };
}
