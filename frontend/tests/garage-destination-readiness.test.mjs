import assert from "node:assert/strict";
import test from "node:test";
import { setImmediate as nextTurn } from "node:timers/promises";
import { createServer } from "vite";

for (const reason of ["timeout", "cancellation"]) test(`a destination module ${reason} releases the wait and cannot resume a late departure`, async t => {
  let release, expire;
  const fixture = { started: false, warmed: [], gate: new Promise(resolve => { release = resolve; }) };
  globalThis.__GARAGE_DESTINATION_MODULE__ = fixture;
  const vite = await createServer({ appType: "custom", logLevel: "error", optimizeDeps: { noDiscovery: true, include: [] },
    server: { middlewareMode: true, hmr: false, ws: false }, plugins: [{
      name: "delayed-garage-destination", enforce: "pre",
      resolveId(id) {
        if (id.endsWith("/modes/WorldContents") || id.endsWith("/modes/preloadWorldApproach")) return "\0virtual:delayed-garage-destination";
      },
      load(id) { if (id === "\0virtual:delayed-garage-destination") return `
        const fixture = globalThis.__GARAGE_DESTINATION_MODULE__;
        fixture.started = true;
        await fixture.gate;
        export function preloadWorldApproach(map) { fixture.warmed.push(map.map_id); }
      `; },
    }],
  });
  const nativeTimeout = setTimeout;
  t.mock.method(globalThis, "setTimeout", (callback, ms, ...args) => {
    if (ms === 45000) { expire = callback; return 0; }
    return nativeTimeout(callback, ms, ...args);
  });
  try {
    const { preloadGarageDestination } = await vite.ssrLoadModule("/src/game/alpha/preloadGarageDestination.ts");
    const { useNetworkStore } = await vite.ssrLoadModule("/src/store/session/networkStore.ts");
    const { useWorldStore } = await vite.ssrLoadModule("/src/store/world/worldStore.ts");
    const destination = { id: 7, map: "harbor_gate" };
    useNetworkStore.setState({ room_id: destination.id });
    useWorldStore.setState({ map: { map_id: destination.map } });
    const controller = new AbortController();
    const pending = preloadGarageDestination(destination, controller.signal);
    const failed = assert.rejects(pending, reason === "timeout" ? /Harbor files are still loading/ : { name: "AbortError" });
    for (let i = 0; i < 1000 && !fixture.started; i++) await nextTurn();
    assert.equal(fixture.started, true);
    if (reason === "timeout") expire(); else controller.abort();
    await failed;
    release(); await nextTurn(); await nextTurn();
    assert.deepEqual(fixture.warmed, [], "the late module cannot warm or continue the abandoned departure");
    await preloadGarageDestination(destination, new AbortController().signal);
    assert.deepEqual(fixture.warmed, [destination.map], "an explicit retry can reuse the now-ready module");
  } finally {
    release();
    await vite.close();
    delete globalThis.__GARAGE_DESTINATION_MODULE__;
  }
});
