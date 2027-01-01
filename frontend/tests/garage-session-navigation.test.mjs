import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { JSDOM } from "jsdom";
import { alphaAction, alphaSession, openStagingAccount, returnToStagingSignIn } from "../src/net/stagingAccount.ts";
import { STAGING_TAB_SLOT_KEY, STAGING_TAB_PROFILE_KEY, confirmStagingTabProfile, stagingPortalRequest, stagingSocketProtocol } from "../src/net/stagingTab.ts";
import { garageBrandHeader, garageBackdrop, garageCredentials } from "../src/theme/garageEntry.ts";

test("repeated portal and game handoffs carry one canvas and reuse the loaded game", async () => {
  const base = "https://staging.avensky.com";
  const legacyIcons = '<link rel="icon" type="image/svg+xml" href="/images/logo.svg">' +
    '<link rel="preload" as="image" href="/images/logo.svg">';
  const dom = new JSDOM(legacyIcons + '<div id="root"></div>', { url: base, runScripts: "outside-only" });
  const { window } = dom;
  const { document } = window;
  const game = '<div id="root"></div><script type="module" src="/assets/game.js"></script>';
  const form = garageBrandHeader("/__alpha/entry") + '<main class="garage-entry-body"><section class="garage-entry-card">' +
    '<form method="post" class="garage-credentials" action="/sign-in">' + garageCredentials(true) + "</form></section></main>";
  document.querySelector("#root").innerHTML = garageBackdrop();
  const room = document.querySelector("[data-live-garage]");
  const canvas = room.appendChild(document.createElement("canvas"));
  const posts = [];
  window.fetch = async (url, options) => {
    const path = new URL(url, base).pathname;
    posts.push([options.method, path]);
    const publicForm = path === "/__alpha/sign-out" || (path === "/sign-in" && options.credentials === "omit");
    return { ok: true, url: base + (publicForm ? "/sign-in" : "/"), headers: new Headers({ "content-type": "text/html" }),
      text: async () => publicForm ? form : game };
  };
  window.addEventListener("avensky:leave-game", () => document.querySelector("#root").remove());
  window.addEventListener("avensky:resume-game", event => {
    event.preventDefault();
    document.querySelector("#root").append(room);
    document.querySelector("#startup-screen").remove();
  });
  try {
    window.eval(await readFile(new URL("../public/images/sign-in-navigation.js", import.meta.url), "utf8"));
    for (let session = 0; session < 2; session++) {
      await window.avenskyPortalNavigation.showSignIn(true);
      if (session === 0) await window.avenskyPortalNavigation.showSignIn(true);
      assert.equal(window.location.pathname, "/sign-in");
      assert.equal(document.head.querySelector('[href="/images/logo.svg"]'), null);
      assert.equal(document.head.querySelectorAll('link[rel="icon"]').length, 1);
      assert.equal(document.head.querySelector('link[rel="icon"]').getAttribute("href"), "/__alpha/entry/logo.svg");
      assert.equal(document.querySelectorAll(".garage-entry-header").length, 1);
      assert.equal(document.querySelectorAll(".garage-credentials").length, 1);
      assert.equal(document.body.querySelector("canvas"), canvas);
      const resumed = new Promise(resolve => window.addEventListener("avensky:resume-game", resolve, { once: true }));
      document.querySelector("form").dispatchEvent(new window.Event("submit", { cancelable: true, bubbles: true }));
      await resumed;
      assert.equal(window.location.pathname, "/");
      assert.equal(document.querySelector("#root canvas"), canvas);
    }
    assert.deepEqual(posts, ["/__alpha/sign-out", "/__alpha/sign-out", "/sign-in", "/__alpha/sign-out", "/sign-in"]
      .map(path => ["POST", path]));
    posts.length = 0;
    await window.avenskyPortalNavigation.showSignIn(false, "You signed in on another device.");
    assert.deepEqual(posts, [[undefined, "/sign-in"]], "a replaced socket never posts a logout");
    assert.match(document.querySelector(".garage-notices").textContent, /another device/);
    assert.equal(document.querySelector("canvas"), canvas);
    assert.equal(document.querySelectorAll("canvas").length, 1);
  } finally {
    window.close();
  }
});

const base = "https://staging.avensky.com";
const credentials = '<main class="garage-entry-body"><section class="garage-entry-card">' +
  '<form method="post" class="garage-credentials" action="/sign-in">' + garageCredentials(true) +
  '</form><div class="garage-recovery"><a href="/__alpha/forgot-password">Forgot password?</a></div></section></main>';
const protectedPage = '<div id="root"></div><script type="module" src="/assets/game.js"></script>';
const portalScript = await readFile(new URL("../public/images/sign-in-navigation.js", import.meta.url), "utf8");
function fixtureLocks(window, held = new Set()) {
  Object.defineProperty(window.navigator, "locks", { configurable: true, value: {
    async request(name, options, callback) {
      assert.equal(options.mode, "exclusive");
      assert.equal(options.ifAvailable, true);
      if (held.has(name)) return callback(null);
      held.add(name);
      try { return await callback({ name }); }
      finally { held.delete(name); }
    },
  } });
}


test("a blocked tab can open the public sign-in form without logging out the active tab", async () => {
  const { window } = new JSDOM('<div id="root">' + garageBackdrop() + '</div>', { url: base, runScripts: "outside-only" });
  const { document } = window;
  const canvas = document.querySelector("[data-live-garage]").appendChild(document.createElement("canvas"));
  const previous = Object.getOwnPropertyDescriptor(globalThis, "window");
  const requests = [];
  try {
    Object.defineProperty(globalThis, "window", { value: window, configurable: true });
    window.eval(portalScript);
    window.addEventListener("avensky:leave-game", () => document.querySelector("#root").remove());
    window.fetch = async (url, options) => {
      requests.push([options.method ?? "GET", new URL(url, base).href, options.credentials]);
      // An authenticated request would redirect back to the blocked game.
      return options.credentials === "omit"
        ? { ok: true, url: base + "/sign-in", text: async () => garageBrandHeader("/__alpha/entry") + credentials.replace("garage-entry-body", 'garage-entry-body" data-tab-grants="1') }
        : { ok: true, url: base + "/", text: async () => protectedPage };
    };
    await Promise.all([returnToStagingSignIn(false, "other-tab"), returnToStagingSignIn(false, "other-tab")]);
    assert.deepEqual(requests, [["GET", base + "/sign-in", "omit"]], "two taps fetch one public form and never POST logout");
    assert.equal(window.location.pathname, "/sign-in");
    assert.equal(document.querySelector("#root"), null);
    assert.equal(document.querySelectorAll('form.garage-credentials[action="/sign-in"]').length, 1);
    assert.match(document.querySelector(".garage-notices [role=status]").textContent, /without changing the other tabs/i);
    assert.equal(document.querySelectorAll("canvas").length, 1);
    assert.equal(document.querySelector("[data-live-garage] canvas"), canvas);
  } finally {
    if (previous) Object.defineProperty(globalThis, "window", previous);
    else delete globalThis.window;
    window.close();
  }
});

test("independent sign-in rejects a legacy portal without changing any account", async () => {
  const { window } = new JSDOM('<div id="root"></div>', { url: base, runScripts: "outside-only" });
  const previous = Object.getOwnPropertyDescriptor(globalThis, "window");
  const requests = [];
  try {
    Object.defineProperty(globalThis, "window", { value: window, configurable: true });
    window.avenskyPortalNavigation = { showSignIn() { throw Error("legacy navigation was invoked"); } };
    await assert.rejects(returnToStagingSignIn(false, "other-tab"), /portal needs an update/);
    delete window.avenskyPortalNavigation;
    window.eval(portalScript);
    window.fetch = async (url, options) => {
      requests.push([url, options.method ?? "GET", options.credentials]);
      return { ok: true, url: base + "/sign-in", text: async () => credentials };
    };
    await assert.rejects(returnToStagingSignIn(false, "other-tab"), /portal needs an update/);
    assert.equal(requests.length, 1);
    assert.equal(requests[0][1], "GET");
    assert.equal(requests[0][2], "omit");
    assert.equal(window.document.querySelector('form.garage-credentials'), null);
    assert.ok(window.document.querySelector("#root"));
  } finally {
    if (previous) Object.defineProperty(globalThis, "window", previous);
    else delete globalThis.window;
    window.close();
  }
});

test("a fast sign-in interrupts the logout dissolve without retiring the next login", async () => {
  const { window, document, canvas } = entryFixture();
  try {
    const main = document.querySelector("main");
    const source = document.createElement("main");
    source.className = "welcome-screen";
    source.innerHTML = '<div class="character-roster"></div>';
    document.body.append(source);
    const navigation = window.avenskyPortalNavigation;
    const reveal = navigation.captureLogout();
    source.remove();
    main.querySelector(".garage-entry-card").dataset.controlsReady = "true";
    reveal();
    await new Promise(resolve => window.requestAnimationFrame(() => window.requestAnimationFrame(resolve)));
    const retired = document.querySelector("#garage-logout-handoff");
    assert.ok(main.classList.contains("garage-entry-incoming"));
    navigation.beginHandoff(main, document.querySelector("body > header"));
    assert.equal(retired.isConnected, false);
    assert.equal(main.classList.contains("garage-entry-incoming"), false);
    assert.equal(document.documentElement.hasAttribute("data-logout-handoff"), false);
    retired.dispatchEvent(new window.Event("animationend"));
    assert.equal(document.documentElement.dataset.entryHandoff, "waiting");
    assert.ok(document.querySelector("#garage-entry-handoff"));
    assert.equal(document.querySelector("canvas"), canvas);
  } finally { window.close(); }
});

test("confirmed logout retires the original UI over the unchanged room, including an early socket close", async () => {
  const dom = new JSDOM('<link rel="stylesheet" href="/assets/game.css"><div id="root">' + garageBackdrop() +
    '<main class="welcome-screen">' + garageBrandHeader("/__alpha/entry") +
    '<div class="character-roster"><img alt="Driver"><div role="button">Driver</div></div></main></div>',
    { url: base, runScripts: "outside-only", pretendToBeVisual: true });
  const { window } = dom, { document } = window;
  const room = document.querySelector("[data-live-garage]"), canvas = room.appendChild(document.createElement("canvas"));
  const roster = document.querySelector(".character-roster");
  const header = document.querySelector(".garage-entry-header"), tabs = document.createElement("nav");
  tabs.className = "garage-entry-actions"; header.append(tabs);
  const style = document.querySelector('link[rel="stylesheet"]');
  window.addEventListener("avensky:leave-game", () => document.querySelector("#root").remove());
  try {
    window.eval(portalScript);
    window.fetch = async () => { throw Error("offline"); };
    await assert.rejects(window.avenskyPortalNavigation.showSignIn(true), /offline/);
    assert.ok(roster.isConnected && !roster.inert, "a failed logout leaves the actual menu available");
    assert.equal(document.querySelector("#garage-logout-handoff"), null);
    window.fetch = async () => {
      document.querySelector(".welcome-screen").remove();
      return { ok: true, url: base + "/sign-in", text: async () => garageBrandHeader("/__alpha/entry") + credentials };
    };
    await window.avenskyPortalNavigation.showSignIn(true);
    const layer = document.querySelector("#garage-logout-handoff");
    assert.equal(document.documentElement.dataset.logoutHandoff, "waiting");
    assert.ok(layer.inert && layer.getAttribute("aria-hidden") === "true");
    assert.equal(layer.querySelector(".character-roster"), roster);
    assert.equal(layer.querySelector(".garage-entry-actions"), tabs);
    assert.equal(layer.querySelector("canvas, form, input, .garage-entry-brand"), null);
    assert.equal(document.querySelectorAll(".garage-entry-brand").length, 1);
    assert.equal(document.body.querySelector("canvas"), canvas);
    assert.equal(style.disabled === true, false, "the retired UI keeps its styling during the blend");
    document.querySelector(".garage-entry-card").dataset.controlsReady = "true";
    await Promise.resolve();
    await new Promise(resolve => window.requestAnimationFrame(() => window.requestAnimationFrame(resolve)));
    const form = document.querySelector("main.garage-entry-body");
    assert.ok(form.classList.contains("garage-entry-incoming") && layer.classList.contains("garage-entry-outgoing"));
    layer.dispatchEvent(new window.Event("animationend"));
    assert.equal(document.querySelector("#garage-logout-handoff"), null);
    assert.equal(document.documentElement.hasAttribute("data-logout-handoff"), false);
    assert.equal(style.disabled, true);
    assert.equal(document.body.querySelector("canvas"), canvas);
    assert.equal(document.querySelectorAll("canvas").length, 1);
  } finally { dom.window.close(); }
});

function entryFixture(hash = "") {
  const dom = new JSDOM('<body class="garage-entry">' + garageBackdrop() + garageBrandHeader("/__alpha/entry") + credentials +
    '</body>', { url: base + "/sign-in" + hash, runScripts: "outside-only", pretendToBeVisual: true });
  const { window } = dom;
  const { document } = window;
  const room = document.querySelector("[data-live-garage]");
  const canvas = room.appendChild(document.createElement("canvas"));
  const requests = [];
  const answers = [];
  window.fetch = async (url, options) => {
    requests.push([options.method ?? "GET", new URL(url, base).pathname]);
    const [status, pathname, html] = answers.shift();
    return { ok: status < 400, url: base + pathname, headers: new Headers({ "content-type": "text/html" }), text: async () => html };
  };
  function mount(event) {
    event.preventDefault();
    const screen = document.createElement("main");
    screen.className = "welcome-screen";
    document.querySelector("#root").append(room, screen);
    document.querySelector("#startup-screen").remove();
  }
  fixtureLocks(window);
  window.eval(portalScript);
  return { window, document, canvas, requests, answers, mount,
    submit: () => document.querySelector("form").dispatchEvent(new window.Event("submit", { bubbles: true, cancelable: true })),
    tick: () => new Promise(resolve => setImmediate(resolve)) };
}

test("three duplicate-like tabs assign independent sign-in slots and retain each through MFA", async () => {
  const fixtures = [entryFixture(), entryFixture(), entryFixture()];
  const selected = [];
  const oldSlot = "1".repeat(32);
  const factor = '<main class="garage-entry-body" data-tab-grants="1"><section class="garage-entry-card">' +
    '<form method="post" action="/sign-in"><input type="hidden" name="challenge" value="fixture"><input name="code"></form></section></main>';
  try {
    for (const { window, document, submit, tick, mount } of fixtures) {
      window.sessionStorage.setItem(STAGING_TAB_SLOT_KEY, oldSlot);
      window.sessionStorage.setItem(STAGING_TAB_PROFILE_KEY, "previous");
      document.querySelector("main").dataset.tabGrants = "1";
      const requests = [];
      window.fetch = async (url, options) => {
        requests.push({ path: new URL(url).pathname, selector: options.headers.get("X-Avensky-Tab-Slot") });
        const first = requests.length === 1;
        return { ok: true, url: base + (first ? "/__alpha/tab-session/sign-in" : "/"),
          headers: new Headers({ "content-type": "text/html" }), text: async () => first ? factor : protectedPage };
      };
      submit();
      await tick();
      const slot = window.sessionStorage.getItem(STAGING_TAB_SLOT_KEY);
      assert.match(slot, /^[0-9a-f]{32}$/);
      assert.notEqual(slot, oldSlot);
      assert.equal(window.sessionStorage.getItem(STAGING_TAB_PROFILE_KEY), null);
      assert.equal(window.localStorage.getItem(STAGING_TAB_SLOT_KEY), null);
      assert.equal(window.location.pathname, "/sign-in");
      window.addEventListener("avensky:resume-game", mount);
      submit();
      await tick();
      assert.deepEqual(requests, [1, 2].map(() => ({ path: "/__alpha/tab-session/sign-in", selector: slot })));
      assert.equal(window.location.pathname, "/");
      assert.equal(window.sessionStorage.getItem(STAGING_TAB_SLOT_KEY), slot);
      selected.push(slot);
    }
    assert.equal(new Set(selected).size, 3);
    for (const [i, fixture] of fixtures.entries())
      assert.equal(fixture.window.sessionStorage.getItem(STAGING_TAB_SLOT_KEY), selected[i]);
  } finally { for (const { window } of fixtures) window.close(); }
});

test("tab-local selector and player identity fail closed without legacy fallback", async () => {
  const { window } = new JSDOM("", { url: base, runScripts: "outside-only" });
  const previous = Object.getOwnPropertyDescriptor(globalThis, "window");
  try {
    Object.defineProperty(globalThis, "window", { value: window, configurable: true });
    assert.equal(stagingSocketProtocol(), undefined);
    assert.equal(stagingSocketProtocol(true), "avensky-reconnect-v1");
    const slot = "c".repeat(32);
    window.sessionStorage.setItem(STAGING_TAB_SLOT_KEY, slot);
    assert.equal(stagingSocketProtocol(), "avensky-tab-v1.invalid", "no socket before lease");
    fixtureLocks(window);
    window.eval(portalScript);
    assert.equal(await window.avenskyPortalNavigation.ensureTabLease(), true);
    assert.equal(stagingSocketProtocol(), "avensky-tab-v1." + slot);
    assert.equal(stagingSocketProtocol(true), "avensky-tab-reconnect-v1." + slot);
    const request = stagingPortalRequest("/__alpha/account/email-request");
    assert.equal(request.path, "/__alpha/tab-session/account/email-request");
    assert.equal(request.headers.get("X-Avensky-Tab-Slot"), slot);
    assert.equal(confirmStagingTabProfile("profile-a"), true);
    assert.equal(confirmStagingTabProfile("profile-a"), true);
    assert.equal(confirmStagingTabProfile("profile-b"), false);
    assert.equal(window.sessionStorage.getItem(STAGING_TAB_PROFILE_KEY), "profile-a");
    assert.equal(window.localStorage.getItem(STAGING_TAB_PROFILE_KEY), null);
    window.sessionStorage.setItem(STAGING_TAB_SLOT_KEY, "corrupt");
    assert.equal(stagingSocketProtocol(), "avensky-tab-v1.invalid");
    assert.equal(stagingPortalRequest("/__alpha/session").headers.get("X-Avensky-Tab-Slot"), "invalid");
    window.sessionStorage.removeItem(STAGING_TAB_SLOT_KEY);
    assert.equal(stagingSocketProtocol(), "avensky-tab-v1.invalid", "lost storage cannot fall back to legacy");
  } finally {
    if (previous) Object.defineProperty(globalThis, "window", previous);
    else delete globalThis.window;
    window.close();
  }
});

test("selected account actions and native account reload never use the legacy route", async () => {
  const slot = "a".repeat(32), accountPath = "/__alpha/tab-session/account";
  const account = garageBrandHeader("/__alpha/entry") +
    '<main class="garage-entry-body" data-tab-grants="1"><section class="garage-entry-card"><h2 id="two-factor">Selected account</h2></section></main>';
  const fixture = entryFixture();
  const previous = Object.getOwnPropertyDescriptor(globalThis, "window");
  const previousFetch = Object.getOwnPropertyDescriptor(globalThis, "fetch");
  const { window } = fixture;
  const requests = [];
  let profileId = "profile-a";
  try {
    window.sessionStorage.setItem(STAGING_TAB_SLOT_KEY, slot);
    assert.equal(await window.avenskyPortalNavigation.ensureTabLease(), true);
    Object.defineProperty(globalThis, "window", { value: window, configurable: true });
    Object.defineProperty(globalThis, "fetch", { configurable: true, value: async (url, options) => {
      requests.push([url, options.headers.get("X-Avensky-Tab-Slot"), options.headers.get("X-Avensky-Expected-Profile")]);
      return { ok: true, headers: new Headers({ "content-type": "application/json" }), json: async () => ({
        email: "fixture@example.test", admin: false, profileId, message: "Synthetic result",
      }) };
    } });
    assert.equal((await alphaSession("profile-a")).email, "fixture@example.test");
    profileId = "profile-b";
    await assert.rejects(alphaSession("profile-a"), /does not match/);
    await alphaAction("account/email-request", { newEmail: "fixture@example.test" }, "profile-a");
    assert.deepEqual(requests, [
      ["/__alpha/tab-session/session", slot, null],
      ["/__alpha/tab-session/session", slot, null],
      ["/__alpha/tab-session/account/email-request", slot, "profile-a"],
    ]);
    const portal = [];
    window.fetch = async (url, options) => {
      const path = new URL(url).pathname;
      portal.push([path, options.headers.get("X-Avensky-Tab-Slot")]);
      return { ok: true, url: base + (path.endsWith("sign-out") ? "/sign-in" : accountPath),
        headers: new Headers({ "content-type": "text/html" }),
        text: async () => path.endsWith("sign-out") ? garageBrandHeader("/__alpha/entry") + credentials : account };
    };
    await openStagingAccount("#two-factor");
    assert.equal(window.location.pathname, accountPath);
    assert.match(window.document.querySelector("main").textContent, /Selected account/);
    await window.avenskyPortalNavigation.showSignIn(true);
    assert.deepEqual(portal, [[accountPath, slot], ["/__alpha/tab-session/sign-out", slot]]);
    assert.equal(window.location.pathname, "/sign-in");
  } finally {
    if (previous) Object.defineProperty(globalThis, "window", previous);
    else delete globalThis.window;
    if (previousFetch) Object.defineProperty(globalThis, "fetch", previousFetch);
    else delete globalThis.fetch;
    window.close();
  }
  const { window: reload } = new JSDOM('<body class="garage-entry">' + garageBackdrop() +
    garageBrandHeader("/__alpha/entry") + '<main class="garage-entry-body"><section class="garage-entry-card">' +
    '<div data-tab-bootstrap="' + accountPath + '">Loading</div></section></main></body>',
    { url: base + accountPath, runScripts: "outside-only" });
  try {
    reload.sessionStorage.setItem(STAGING_TAB_SLOT_KEY, slot);
    reload.fetch = async (url, options) => {
      assert.equal(new URL(url).pathname, accountPath);
      assert.equal(options.headers.get("X-Avensky-Tab-Slot"), slot);
      return { ok: true, url: base + accountPath, headers: new Headers({ "content-type": "text/html" }), text: async () => account };
    };
    fixtureLocks(reload);
    reload.eval(portalScript);
    await new Promise(resolve => setImmediate(resolve));
    assert.match(reload.document.querySelector("main").textContent, /Selected account/);
    assert.equal(reload.location.pathname, accountPath);
  } finally { reload.close(); }
});

for (const preview of ["#palm-benches", "#palm-signals", "#palm-saturn-west", "#palm-saturn-east", "#palm-saturn-north", "#palm-saturn-south", "#palm-16th-saturn", "#palm-early-lefts", "#strand-north", "#coronado-island"]) test(preview + " survives a failed sign-in and MFA before the game mounts", async () => {
  const { window, document, answers, requests, mount, submit, tick } = entryFixture(preview);
  try {
    const factor = '<main class="garage-entry-body"><section class="garage-entry-card">' +
      '<form method="post" action="/sign-in"><input type="hidden" name="challenge" value="fixture">' +
      '<input name="code"></form></section></main>';
    answers.push([400, "/sign-in", credentials], [200, "/sign-in", factor], [200, "/", protectedPage]);
    for (let attempt = 0; attempt < 2; attempt++) {
      submit();
      await tick();
      assert.equal(window.location.href, base + "/sign-in" + preview);
    }
    let atMount;
    window.addEventListener("avensky:resume-game", event => {
      atMount = window.location.href;
      mount(event);
    });
    document.querySelector("[name=code]").value = "123456";
    submit();
    await tick();
    assert.equal(atMount, base + "/?ib-loop-check" + preview);
    assert.deepEqual(requests, Array(3).fill(["POST", "/sign-in"]));
    assert.equal(window.sessionStorage.length + window.localStorage.length, 0);
  } finally { window.close(); }
});

test("sign-in never treats arbitrary fragments as return addresses", async () => {
  for (const hash of ["", "#//example.test", "#palm-benches?takeover=1", "#strand-north?takeover=1", "#coronado-island?takeover=1"]) {
    const { window, answers, mount, submit, tick } = entryFixture(hash);
    try {
      window.addEventListener("avensky:resume-game", mount);
      answers.push([200, "/", protectedPage]);
      submit();
      await tick();
      assert.equal(window.location.href, base + "/");
    } finally { window.close(); }
  }
});

test("submitted credentials stay hidden until the roster starts its camera shot", async () => {
  const { window, document, canvas, answers, mount, submit, tick } = entryFixture();
  try {
    window.addEventListener("avensky:resume-game", mount);
    const email = document.querySelector('[name="email"]');
    const password = document.querySelector('[name="password"]');
    email.value = "fixture-player@example.test";
    password.type = "text";
    password.value = "fixture-secret";
    password.focus();
    const card = document.querySelector(".garage-entry-card");
    card.getBoundingClientRect = () => ({ left: 33, top: 62, width: 299 });
    answers.push([200, "/", protectedPage]);
    submit();
    await tick();
    const layer = document.querySelector("#garage-entry-handoff");
    assert.equal(layer.inert, true);
    assert.equal(layer.getAttribute("aria-hidden"), "true");
    assert.equal(layer.querySelector("input,button,textarea,form,a,[tabindex],[href]"), null);
    assert.doesNotMatch(layer.innerHTML, /fixture-secret|fixture-player/);
    assert.equal(layer.querySelector(".garage-entry-card"), null, "submission never brings back the old form");
    assert.equal(document.querySelector(".garage-handoff-status").textContent, "Loading characters…");
    assert.equal(email.value, "");
    assert.equal(password.value, "");
    assert.equal(password.type, "password");
    assert.notEqual(document.activeElement, password);
    assert.equal(document.querySelector("canvas"), canvas);
    assert.equal(document.querySelectorAll(".garage-entry-header").length, 1);

    for (const detail of ["pending", "roster"]) window.dispatchEvent(new window.CustomEvent("avensky:entry-view", { detail }));
    assert.equal(document.documentElement.dataset.entryHandoff, "waiting");
    const screen = document.querySelector(".welcome-screen");
    assert.equal(screen.inert, true);
    const interactive = new Promise(resolve => window.addEventListener("avensky:entry-interactive", resolve, { once: true }));
    window.dispatchEvent(new window.Event("avensky:roster-framing"));
    await interactive;
    assert.equal(screen.inert, false);
    assert.equal(document.documentElement.dataset.entryHandoff, "fading");
    layer.dispatchEvent(new window.Event("animationend", { bubbles: true }));
    assert.equal(document.querySelector("#garage-entry-handoff"), null);
    assert.equal(document.documentElement.hasAttribute("data-entry-handoff"), false);
    assert.equal(document.querySelector("canvas"), canvas);
  } finally { window.close(); }
});

test("a pending POST hides the whole portal card, submits once and restores fields on network failure", async () => {
  const { window, document, tick, canvas } = entryFixture();
  try {
    let rejectRequest;
    const sent = [];
    window.fetch = async (_url, options) => {
      sent.push(options.body.toString());
      return new Promise((_resolve, reject) => { rejectRequest = reject; });
    };
    const form = document.querySelector("form");
    const card = form.closest(".garage-entry-card");
    const email = form.querySelector("[name=email]");
    const password = form.querySelector("[name=password]");
    email.value = "fixture@example.test";
    password.value = "fixture-password";
    password.focus();
    const submit = () => form.dispatchEvent(new window.Event("submit", { bubbles: true, cancelable: true }));
    submit();
    assert.equal(card.dataset.portalSubmitting, "true");
    assert.equal(form.inert, true);
    assert.equal(form.getAttribute("aria-hidden"), "true");
    assert.equal(card.querySelector('[data-portal-submit-status][role=status]').textContent, "Signing in…");
    submit();
    assert.equal(sent.length, 1);
    const fields = new URLSearchParams(sent[0]);
    assert.equal(fields.get("email"), email.value);
    assert.equal(fields.get("password"), password.value);
    rejectRequest(Error("connection lost"));
    await tick();
    assert.equal(card.hasAttribute("data-portal-submitting"), false);
    assert.equal(form.getAttribute("aria-hidden"), null);
    assert.equal(card.querySelector("[data-portal-submit-status]"), null);
    assert.equal(form.querySelector("[name=password]").value, "fixture-password");
    assert.match(card.querySelector("[data-portal-feedback]").textContent, /Check your connection/);
    assert.equal(document.activeElement, password);
    assert.equal(document.querySelector("canvas"), canvas);
  } finally { window.close(); }
});

test("non-login forms also show a pending status, preserve the clicked action and reveal the returned form", async () => {
  const { window, document, tick } = entryFixture();
  try {
    const card = document.querySelector(".garage-entry-card");
    card.innerHTML = '<form method="post" action="/__alpha/forgot-password"><input name="email" value="fixture@example.test">' +
      '<button type="submit" name="decision" value="send">Send</button></form>';
    const form = card.querySelector("form");
    let resolveRequest;
    let sent;
    window.fetch = async (_url, options) => {
      sent = options.body.toString();
      return new Promise(resolve => { resolveRequest = resolve; });
    };
    form.dispatchEvent(new window.SubmitEvent("submit", { bubbles: true, cancelable: true, submitter: form.querySelector("button") }));
    assert.equal(new URLSearchParams(sent).get("decision"), "send");
    assert.equal(card.querySelector("[data-portal-submit-status]").textContent, "Sending request…");
    resolveRequest({ ok: false, url: base + "/__alpha/forgot-password", headers: new Headers({ "content-type": "text/html" }),
      text: async () => '<main class="garage-entry-body"><section class="garage-entry-card"><p role="alert">Try again</p><form method="post" action="/__alpha/forgot-password"></form></section></main>' });
    await tick();
    assert.equal(document.querySelector("[data-portal-submit-status]"), null);
    assert.match(document.querySelector("[role=alert]").textContent, /Try again/);
    assert.ok(document.querySelector("form"));
  } finally { window.close(); }
});

test("a rejected password and the MFA challenge remain real forms; a failed verified module retries using GET", async () => {
  const { window, document, canvas, answers, requests, mount, submit, tick } = entryFixture();
  try {
    const factor = '<main class="garage-entry-body"><section class="garage-entry-card garage-entry-account">' +
      '<form method="post" action="/sign-in"><input type="hidden" name="challenge" value="used-challenge">' +
      '<input name="code" autocomplete="one-time-code"><button>Verify</button></form></section></main>';
    answers.push([400, "/sign-in", credentials], [200, "/sign-in", factor], [200, "/", protectedPage]);
    submit();
    await tick();
    assert.ok(document.querySelector('form input[name="password"]'));
    assert.equal(document.querySelector("#garage-entry-handoff"), null);
    submit();
    await tick();
    assert.equal(document.querySelector("form input[name=challenge]").value, "used-challenge");
    assert.equal(document.querySelector("#garage-entry-handoff"), null);
    const code = document.querySelector("[name=code]");
    code.value = "123456";
    submit(); // No resume-game listener and no VM module loader: the protected import rejects.
    await tick();
    const retry = document.querySelector("a[href='/']");
    assert.equal(retry?.textContent, "Retry game");
    assert.equal(code.value, "");
    assert.equal(document.querySelector("[name=challenge], #garage-entry-handoff, form"), null);

    const click = new window.MouseEvent("click", { bubbles: true, cancelable: true });
    assert.equal(retry.hasAttribute("data-document-retry"), true, "retry goes through a fresh document rather than the failed module cache");
    // Observe at the document after the router; jsdom cannot navigate documents.
    document.addEventListener("click", event => {
      assert.equal(event.defaultPrevented, false);
      event.preventDefault();
    }, { once: true });
    retry.dispatchEvent(click);
    assert.equal(document.querySelector("canvas"), canvas);
    assert.deepEqual(requests, [["POST","/sign-in"],["POST","/sign-in"],["POST","/sign-in"]]);
  } finally { window.close(); }
});

test("a protected build without entry events releases the previous shell", async () => {
  const { window, document, answers, mount, submit, tick } = entryFixture();
  try {
    window.addEventListener("avensky:resume-game", mount);
    const timers = new Map();
    window.setTimeout = (fn, delay) => { timers.set(delay, fn); return delay; };
    window.matchMedia = () => ({ matches: true });
    answers.push([200, "/", protectedPage]);
    submit();
    await tick();
    assert.ok(document.querySelector("#garage-entry-handoff"));
    timers.get(1600)();
    assert.equal(document.querySelector("#garage-entry-handoff"), null);
    assert.ok(document.querySelector("#root canvas"));
  } finally { window.close(); }
});

test("a stalled avatar and an unavailable renderer both release the roster", async () => {
  for (const rendererUnavailable of [false, true]) {
    const { window, document, answers, mount, submit, tick } = entryFixture();
    try {
      window.addEventListener("avensky:resume-game", mount);
      const timers = new Map();
      window.setTimeout = (fn, delay) => { timers.set(delay, fn); return delay; };
      answers.push([200, "/", protectedPage]);
      submit();
      await tick();
      if (rendererUnavailable) document.querySelector("[data-live-garage]").dataset.garageUnavailable = "true";
      window.dispatchEvent(new window.CustomEvent("avensky:entry-view", { detail: "roster" }));
      const screen = document.querySelector(".welcome-screen");
      if (rendererUnavailable) assert.equal(timers.has(480), false, "no camera to wait for");
      else {
        assert.equal(screen.inert, true);
        timers.get(480)();
      }
      await new Promise(resolve => window.requestAnimationFrame(() => window.requestAnimationFrame(resolve)));
      assert.equal(document.documentElement.dataset.entryHandoff, "fading");
      assert.notEqual(screen.inert, true);
      document.querySelector("#garage-entry-handoff").dispatchEvent(new window.Event("animationend"));
      assert.equal(document.querySelector("#garage-entry-handoff"), null);
    } finally { window.close(); }
  }
});

test("a warm portal waits for matching game CSS before resuming the roster", async () => {
  const { window, document, answers, mount, submit, tick } = entryFixture();
  try {
    let resumes = 0;
    window.addEventListener("avensky:resume-game", event => { resumes++; mount(event); });
    answers.push([200, "/", protectedPage + '<link rel="stylesheet" href="/assets/game-new.css">']);
    submit();
    await tick();
    const link = document.querySelector('link[href$="/assets/game-new.css"]');
    assert.ok(link);
    assert.equal(resumes, 0, "never paint an unstyled roster before CSS arrives");
    link.dispatchEvent(new window.Event("load"));
    await tick();
    assert.equal(resumes, 1);
    assert.ok(document.querySelector("#root canvas"));
  } finally { window.close(); }
});

test("a missing game stylesheet leaves an explicit fresh-document retry", async () => {
  const { window, document, answers, mount, submit, tick, requests } = entryFixture();
  try {
    let resumes = 0;
    window.addEventListener("avensky:resume-game", event => { resumes++; mount(event); });
    answers.push([200, "/", protectedPage + '<link rel="stylesheet" href="/assets/game-new.css">']);
    submit();
    await tick();
    document.querySelector('link[href$="/assets/game-new.css"]').dispatchEvent(new window.Event("error"));
    await tick();
    assert.equal(resumes, 0);
    assert.ok(document.querySelector("a[data-document-retry]"));
    assert.equal(document.querySelector("#root"), null);
    assert.deepEqual(requests, [["POST", "/sign-in"]]);
  } finally { window.close(); }
});

test("a newer protected release never resumes the previous module", async () => {
  const { window, document, answers, mount, submit, tick, requests } = entryFixture();
  try {
    let resumes = 0;
    window.addEventListener("avensky:resume-game", event => { resumes++; mount(event); });
    answers.push([200, "/", protectedPage]);
    submit();
    await tick();
    assert.equal(resumes, 1);
    window.addEventListener("avensky:leave-game", () => document.querySelector("#root")?.remove());
    window.fetch = async (url, options) => {
      requests.push([options.method ?? "GET", new URL(url, base).pathname]);
      return { ok: true, url: base + "/sign-in", text: async () => garageBrandHeader("/__alpha/entry") + credentials };
    };
    await window.avenskyPortalNavigation.showSignIn(false, "Return to sign-in");
    window.fetch = async (url, options) => {
      requests.push([options.method ?? "GET", new URL(url, base).pathname]);
      return { ok: true, url: base + "/", headers: new Headers({ "content-type": "text/html" }),
        text: async () => protectedPage.replace("/assets/game.js", "/assets/game-next.js") };
    };
    submit();
    await tick();
    // jsdom does not implement a full-document Location.replace, but the stale
    // resume and dynamic import must not happen in the original document.
    assert.equal(resumes, 1);
    assert.equal(document.querySelector("#root"), null);
    assert.deepEqual(requests, [["POST", "/sign-in"], ["GET", "/sign-in"], ["POST", "/sign-in"]]);
  } finally { window.close(); }
});

test("the fatal recovery surface has intrinsic brand and control sizing without external styles", async () => {
  const { default: ts } = await import("typescript");
  const { createRequire } = await import("node:module");
  const { createElement } = await import("react");
  const { renderToStaticMarkup } = await import("react-dom/server");
  const source = await readFile(new URL("../src/StagingLoadError.tsx", import.meta.url), "utf8");
  const compiled = ts.transpileModule(source, { compilerOptions: {
    jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022,
  }}).outputText;
  const module = { exports: {} };
  new Function("require", "module", "exports", compiled)(createRequire(import.meta.url), module, module.exports);
  const html = renderToStaticMarkup(createElement(module.exports.StagingLoadError));
  const { window } = new JSDOM(html);
  try {
    const { document } = window;
    const main = document.querySelector('main[role="alert"]');
    assert.ok(main);
    assert.equal(main.style.position, "fixed");
    assert.equal(main.style.overflow, "auto");
    assert.equal(document.querySelector("img").getAttribute("width"), "32");
    assert.equal(document.querySelector("img").getAttribute("height"), "32");
    assert.equal(document.querySelector("button").style.minHeight, "48px");
    assert.equal(document.querySelector("button").textContent, "Retry game");
    assert.equal(document.querySelector("link[rel=stylesheet]"), null);
  } finally { window.close(); }
});


test("copied portal storage cannot use the original tab lease or POST a logout", async () => {
  const held = new Set(), slot = "b".repeat(32);
  const tabs = [new JSDOM("", { url: base, runScripts: "outside-only" }), new JSDOM("", { url: base, runScripts: "outside-only" })];
  try {
    for (const { window } of tabs) {
      fixtureLocks(window, held);
      window.sessionStorage.setItem(STAGING_TAB_SLOT_KEY, slot);
      window.eval(portalScript);
    }
    assert.equal(await tabs[0].window.avenskyPortalNavigation.ensureTabLease(), true);
    assert.equal(await tabs[1].window.avenskyPortalNavigation.ensureTabLease(), false);
    assert.equal(tabs[0].window.avenskyPortalNavigation.hasTabLease(slot), true);
    let requests = 0;
    tabs[1].window.fetch = async () => { requests++; throw Error("Unexpected request"); };
    await assert.rejects(tabs[1].window.avenskyPortalNavigation.showSignIn(true), /cannot use another tab/);
    assert.equal(requests, 0);
    assert.equal(tabs[0].window.avenskyPortalNavigation.hasTabLease(slot), true);
  } finally { for (const { window } of tabs) window.close(); }
});
