import assert from "node:assert/strict";
import test from "node:test";
import { JSDOM } from "jsdom";
import { createServer } from "vite";

test("terminal staging closes pause retries and leave the winning player's cookie alone", async t => {
  const dom = new JSDOM("", { url: "https://staging.avensky.com/", pretendToBeVisual: true });
  const sockets = [], requests = [], formRequests = [];
  class Socket {
    static OPEN = 1;
    static CONNECTING = 0;
    readyState = 0;
    bufferedAmount = 0;
    constructor(url, protocols) { this.url = url; this.protocols = protocols; sockets.push(this); }
    open() { this.readyState = 1; this.onopen?.(); }
    close(code = 1000) {
      if (this.readyState === 3) return;
      this.readyState = 3;
      this.onclose?.({ code });
    }
    receive(packet) { this.onmessage?.({ data: JSON.stringify(packet) }); }
    send() {}
  }
  const originals = new Map();
  for (const [key, value] of Object.entries({
    window: dom.window, document: dom.window.document, localStorage: dom.window.localStorage,
    navigator: dom.window.navigator, HTMLElement: dom.window.HTMLElement, CustomEvent: dom.window.CustomEvent,
    WebSocket: Socket,
    fetch: (path, options) => new Promise(resolve => {
      requests.push(Object.assign(resolve, { path, headers: options.headers }));
    }),
  })) {
    originals.set(key, Object.getOwnPropertyDescriptor(globalThis, key));
    Object.defineProperty(globalThis, key, { value, writable: true, configurable: true });
  }
  const vite = await createServer({
    mode: process.env.VITE_DEPLOY_ENV || "development",
    define: {
      "import.meta.env.MODE": JSON.stringify("staging"),
      "import.meta.env.VITE_DEPLOY_ENV": JSON.stringify("staging"),
      "import.meta.env.VITE_RUST_WS_URL": JSON.stringify("wss://staging.avensky.com/ws/"),
    },
    server: { middlewareMode: true, hmr: false, ws: false }, appType: "custom", logLevel: "error",
  });
  let transport;
  try {
    transport = await vite.ssrLoadModule("/src/net/rustSocket.ts");
    const { useSocialStore: social } = await vite.ssrLoadModule("/src/store/social/socialStore.ts");
    const { useUIStore: ui } = await vite.ssrLoadModule("/src/store/menus/uiStore.ts");
    window.avenskyPortalNavigation = { async showSignIn(...args) { formRequests.push(args); }, hasTabLease(slot) { return slot === "a".repeat(32); } };
    t.mock.timers.enable({ apis: ["setTimeout", "setInterval"] });
    const stayPaused = () => {
      const count = sockets.length;
      window.dispatchEvent(new window.Event("focus"));
      document.dispatchEvent(new window.Event("visibilitychange"));
      t.mock.timers.tick(30_000);
      assert.equal(sockets.length, count, "no foreground, watchdog or timer retry");
    };
    const first = transport.connectRustServer();
    assert.equal(first.url, "wss://staging.avensky.com/ws/");
    assert.equal(first.protocols, undefined);
    first.close(4002);
    assert.equal(social.getState().entryIssue?.kind, "other-tab");
    assert.equal(ui.getState().screen, "welcome");
    assert.deepEqual(formRequests, [], "a duplicate tab keeps its shared cookie");
    stayPaused();

    transport.retryEntryConnection();
    const active = sockets.at(-1);
    assert.equal(active.url, first.url, "the verifier receives the normal WebSocket route");
    assert.equal(active.protocols, "avensky-reconnect-v1", "only a deliberate retry after 4002 requests the session");
    active.open();
    active.receive({ type: "welcome", player_id: "first", server_id: "stage", social_version: 1, staging_sign_in: true });
    active.receive({ type: "social_state", data: { profile: { id: "one", name: "Player" },
      limits: { max_active_worlds: 1 }, players: [], teammates: [], requests: [], groups: [], worlds: [], world_invites: [], maps: [] } });
    active.receive({ type: "social_error", message: "The invitation has expired." });
    assert.equal(social.getState().entryIssue, null, "an in-game social error leaves the transport alone");
    active.close(1006);
    t.mock.timers.tick(3001);
    assert.equal(sockets.length, 3);
    assert.equal(sockets.at(-1).url, first.url);
    assert.equal(sockets.at(-1).protocols, undefined, "transport recovery does not repeat a takeover");
    sockets.at(-1).open();
    sockets.at(-1).receive({ type: "welcome", player_id: "second" });
    requests.shift()({ status: 401 });
    await Promise.resolve();
    assert.deepEqual(formRequests, [], "late verification cannot interrupt a newer healthy socket");
    sockets.at(-1).close(4001);
    assert.match(formRequests[0][1], /another device/);
    assert.equal(formRequests[0][0], false);
    stayPaused();
    await new Promise(resolve => setImmediate(resolve));

    transport.retryEntryConnection();
    assert.equal(sockets.at(-1).url, first.url);
    assert.equal(sockets.at(-1).protocols, undefined, "a replaced credential cannot request the session");
    sockets.at(-1).close(1006);
    requests.shift()({ status: 401 });
    await Promise.resolve();
    assert.match(formRequests[1][1], /Your session ended/);
    assert.equal(formRequests[1][0], false);
    stayPaused();
    await new Promise(resolve => setImmediate(resolve));
    transport.connectRustServer().close(4003);
    assert.deepEqual(formRequests[2], formRequests[1], "explicit revocation and confirmed HTTP expiry use the same public form");
    stayPaused();
    await new Promise(resolve => setImmediate(resolve));

    const slot = "a".repeat(32);
    window.sessionStorage.setItem("avensky.staging.tab-slot.v1", slot);
    window.sessionStorage.removeItem("avensky:staging-tab-profile-v1");
    const scoped = transport.connectRustServer();
    assert.equal(scoped.url, first.url);
    assert.equal(scoped.protocols, "avensky-tab-v1." + slot);
    scoped.close(4002);
    transport.retryEntryConnection();
    const scopedReconnect = sockets.at(-1);
    assert.equal(scopedReconnect.protocols, "avensky-tab-reconnect-v1." + slot);
    scopedReconnect.protocol = scopedReconnect.protocols;
    scopedReconnect.open();
    scopedReconnect.receive({ type: "welcome", player_id: "scoped", server_id: "stage", social_version: 1, staging_sign_in: true });
    scopedReconnect.receive({ type: "social_state", data: { profile: { id: "tab-a", name: "Player A" },
      limits: { max_active_worlds: 1 }, players: [], teammates: [], requests: [], groups: [], worlds: [], world_invites: [], maps: [] } });
    assert.equal(social.getState().view?.profile.id, "tab-a");
    scopedReconnect.receive({ type: "social_state", data: { profile: { id: "tab-b", name: "Player B" },
      limits: { max_active_worlds: 1 }, players: [], teammates: [], requests: [], groups: [], worlds: [], world_invites: [], maps: [] } });
    assert.equal(social.getState().entryIssue?.kind, "session-expired");
    assert.notEqual(social.getState().view?.profile.id, "tab-b");
    assert.equal(formRequests.at(-1)[0], false);
    stayPaused();
    await new Promise(resolve => setImmediate(resolve));

    const { refreshInstalledWorlds, useWorldCatalog } = await vite.ssrLoadModule("/src/store/selection/worldCatalog.ts");
    // Replay the same service interruption for each independent tab lease.
    // The gateway may return an error page before either service is ready.
    for (const [label, status] of [["a", 502], ["b", 503], ["c", 504]]) {
      await t.test(`tab ${label} keeps its own account across HTTP ${status} and retries without takeover`, async () => {
        const slot = label.repeat(32);
        const profile = `tab-${label}`;
        window.avenskyPortalNavigation.hasTabLease = candidate => candidate === slot;
        window.sessionStorage.setItem("avensky.staging.tab-slot.v1", slot);
        window.sessionStorage.setItem("avensky:staging-tab-profile-v1", profile);
        const before = formRequests.length;
        const admit = socket => {
          assert.equal(socket.protocols, "avensky-tab-v1." + slot);
          socket.protocol = socket.protocols;
          socket.open();
          socket.receive({ type: "welcome", player_id: profile, server_id: "stage", social_version: 1, staging_sign_in: true });
          socket.receive({ type: "social_state", data: { profile: { id: profile, name: "Driver" },
            limits: { max_active_worlds: 1 }, players: [], teammates: [], requests: [], groups: [], worlds: [], world_invites: [], maps: ["binational_practice"] } });
          assert.equal(social.getState().view?.profile.id, profile);
        };
        const lose = socket => {
          socket.close(1006);
          const verify = requests.shift();
          assert.equal(verify.path, "/__alpha/tab-session/verify");
          assert.equal(verify.headers.get("X-Avensky-Tab-Slot"), slot);
          return verify;
        };
        const retry = () => {
          const count = sockets.length;
          t.mock.timers.tick(999);
          assert.equal(sockets.length, count, "respect the minimum reconnect delay");
          t.mock.timers.tick(2002);
          assert.equal(sockets.length, count + 1);
          assert.equal(sockets.at(-1).url, first.url);
          assert.equal(sockets.at(-1).protocols, "avensky-tab-v1." + slot);
          return sockets.at(-1);
        };

        const initial = transport.connectRustServer();
        admit(initial);
        lose(initial)({ status });
        await new Promise(resolve => setImmediate(resolve));
        assert.equal(formRequests.length, before, "an unavailable verifier cannot end the session");
        assert.equal(social.getState().entryIssue, null);

        // Two handshakes fail before either receives a welcome. Only the
        // newest loss can still decide whether the tab needs to sign in.
        const previous = lose(retry());
        const current = lose(retry());
        previous({ status: 401 });
        await new Promise(resolve => setImmediate(resolve));
        assert.equal(formRequests.length, before, "a newer loss supersedes the previous probe");
        assert.equal(social.getState().entryIssue, null);
        assert.equal(window.sessionStorage.getItem("avensky.staging.tab-slot.v1"), slot);
        current({ status: 204 });
        await new Promise(resolve => setImmediate(resolve));
        const recovered = retry();
        admit(recovered);
        const stale = lose(recovered);
        const healthy = retry();
        admit(healthy);
        stale({ status: 401 });
        await new Promise(resolve => setImmediate(resolve));
        assert.equal(formRequests.length, before, "a late response must not evict the recovered tab");
        assert.equal(social.getState().view?.profile.id, profile);
        assert.equal(window.sessionStorage.getItem("avensky.staging.tab-slot.v1"), slot);
        assert.equal(window.sessionStorage.getItem("avensky:staging-tab-profile-v1"), profile);

        // Garage departure must refresh the installed maps with this same tab.
        // An asset rejection leaves the account intact and can be retried.
        const catalog = async response => {
          const pending = refreshInstalledWorlds();
          const request = requests.shift();
          assert.match(request.path, /^\/world-builder\/catalog\.json\?t=\d+$/);
          assert.equal(request.headers.get("X-Avensky-Tab-Slot"), slot);
          request(response);
          await pending;
        };
        await catalog(new Response(null, { status: 401 }));
        assert.deepEqual(useWorldCatalog.getState().maps, []);
        await catalog(Response.json({ maps: [
          { map_id: "binational_practice", file: "binational_practice_colliders.json" },
          { map_id: "other", file: "other_colliders.json" },
        ] }));
        assert.deepEqual(useWorldCatalog.getState().maps.map(map => map.id), ["binational_practice"]);
        assert.equal(formRequests.length, before);
        assert.equal(social.getState().view?.profile.id, profile);

        lose(healthy)({ status: 401 });
        await new Promise(resolve => setImmediate(resolve));
        assert.equal(social.getState().entryIssue?.kind, "session-expired");
        assert.equal(formRequests.length, before + 1);
        assert.equal(formRequests.at(-1)[0], false, "expiry is not an explicit sign-out");
        stayPaused();
      });
    }
  } finally {
    transport?.disconnectRustServer();
    t.mock.timers.reset();
    await vite.close();
    dom.window.close();
    for (const [key, previous] of originals) {
      if (previous) Object.defineProperty(globalThis, key, previous);
      else delete globalThis[key];
    }
  }
});
