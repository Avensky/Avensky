import assert from "node:assert/strict";
import { createServer } from "node:https";
import { readFile, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createRequire } from "node:module";
import { execFileSync } from "node:child_process";
import { once } from "node:events";
import { randomBytes } from "node:crypto";
import test from "node:test";
import { testerAccounts } from "./accounts.mjs";
import { createPortal } from "./portal.mjs";
import { LOGIN_FAILED } from "./game-bridge.mjs";

// Opt-in synthetic loopback browser fixture. Never targets staging or a
// persistent profile. Requires local Playwright, Chromium and OpenSSL.
test("real Chromium cookie jar isolates three draft portal grants and active cloned tabs",
  { skip: !process.env.AVENSKY_TEST_CHROMIUM, timeout: 60000 }, async t => {
  const require = createRequire(import.meta.url);
  const { chromium } = require(process.env.AVENSKY_TEST_PLAYWRIGHT || "playwright");
  const dir = await mkdtemp(join(tmpdir(), "avensky-tab-browser-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  execFileSync("openssl", ["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-days", "1",
    "-subj", "/CN=localhost", "-keyout", join(dir, "key.pem"), "-out", join(dir, "cert.pem")],
    { stdio: "ignore" });
  const key = await readFile(join(dir, "key.pem"));
  const cert = await readFile(join(dir, "cert.pem"));
  const helper = await readFile(new URL("../../frontend/src/net/stagingTabSession.mjs", import.meta.url));
  const productionNavigation = await readFile(new URL("../../frontend/public/images/sign-in-navigation.js", import.meta.url), "utf8");
  const emails = ["a@example.test", "b@example.test", "c@example.test"];
  const profiles = new Map(emails.map((email, i) => [email, String(i + 1).repeat(32)]));
  const password = "synthetic tab fixture password only";
  const calls = [];
  const game = {
    async enroll(email, value) {
      if (value !== password || !profiles.has(email)) throw Error(LOGIN_FAILED);
      return profiles.get(email);
    },
    async authenticate(email, value) { return this.enroll(email, value); },
    async sessionChanged(profile) { calls.push(["grant", profile]); },
    async disconnect(profile) { calls.push(["disconnect", profile]); },
  };
  const accounts = testerAccounts(":memory:", randomBytes(32), game);
  let portal;
  const server = createServer({ key, cert }, (req, res) => {
    if (req.url === "/fixture") {
      res.writeHead(200, { "Content-Type": "text/html", "Cache-Control": "no-store" });
      return res.end("<!doctype html><title>Synthetic tab fixture</title>");
    }
    if (req.url === "/fixture-helper.mjs") {
      res.writeHead(200, { "Content-Type": "text/javascript", "Cache-Control": "no-store" });
      return res.end(helper);
    }
    if (req.url === "/") { res.writeHead(200).end(); return; }
    portal.emit("request", req, res);
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const origin = "https://127.0.0.1:" + server.address().port;
  portal = createPortal({ origin, accounts, game });
  t.after(async () => { server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); accounts.close(); });
  const browser = await chromium.launch({ executablePath: process.env.AVENSKY_TEST_CHROMIUM,
    headless: true, args: ["--no-sandbox"] });
  t.after(() => browser.close());
  const context = await browser.newContext({ ignoreHTTPSErrors: true });
  await context.route("**/*", route => new URL(route.request().url()).origin === origin
    ? route.continue() : route.abort());
  async function init(page) {
    return page.evaluate(async () => {
      const { createStagingTabSession } = await import("/fixture-helper.mjs");
      window.tab = createStagingTabSession({
        storage: sessionStorage, locks: navigator.locks, randomUUID: () => crypto.randomUUID(),
        origin: location.origin, fetch: window.fetch.bind(window),
      });
      return window.tab.initialize();
    });
  }
  async function identity(page) {
    return page.evaluate(async () => {
      const response = await window.tab.scopedFetch("/__alpha/session", { headers: { Accept: "application/json" } });
      return { status: response.status, email: (await response.json()).email };
    });
  }
  const pages = [];
  const slots = [];
  for (const email of emails) {
    const page = await context.newPage();
    pages.push(page);
    await page.goto(origin + "/fixture");
    assert.equal((await init(page)).state, "unassigned");
    const chosen = await page.evaluate(() => window.tab.beginIndependentSignIn());
    assert.equal(chosen.state, "selected");
    slots.push(chosen.slot);
    const invite = accounts.issueInvite(email);
    await page.evaluate(async fields => {
      await window.tab.scopedFetch("/__alpha/enroll", { method: "POST", redirect: "manual",
        body: new URLSearchParams(fields) });
    }, { email, password, invite: invite.code });
  }
  assert.equal(new Set(slots).size, 3);
  for (let i = 0; i < 3; i++) assert.deepEqual(await identity(pages[i]), { status: 200, email: emails[i] });
  const cookies = await context.cookies(origin);
  assert.deepEqual(cookies.map(c => c.name).sort(), slots.map(s => "__Host-avensky-alpha-" + s).sort());
  assert.ok(cookies.every(c => c.httpOnly && c.secure));
  // A genuine native navigation sends no selector. It must not be mistaken
  // for a successful integrated game bootstrap.
  assert.equal(await pages[0].evaluate(async () => (await fetch("/__alpha/session")).status), 401);
  // Real reload retains that tab's sessionStorage and reacquires its lease.
  await pages[0].reload();
  assert.deepEqual(await init(pages[0]), { state: "selected", slot: slots[0] });
  for (let i = 0; i < 3; i++) assert.deepEqual(await identity(pages[i]), { status: 200, email: emails[i] });
  // A popup with an opener inherits a copy of the original sessionStorage.
  const popupPromise = pages[0].waitForEvent("popup");
  await pages[0].evaluate(() => window.open("/fixture", "_blank"));
  const popup = await popupPromise;
  await popup.waitForLoadState();
  const copied = await popup.evaluate(() => sessionStorage.getItem("avensky.staging.tab-slot.v1"));
  assert.equal(copied, slots[0]);
  assert.equal((await init(popup)).state, "duplicate-or-unavailable");
  assert.equal(await popup.evaluate(() => {
    try { window.tab.scopedFetch("/__alpha/session"); return false; } catch { return true; }
  }), true);
  await popup.close();
  for (let i = 0; i < 3; i++) assert.deepEqual(await identity(pages[i]), { status: 200, email: emails[i] });
  // Do not sign out real accounts. This isolated synthetic account exercises
  // the mutation and confirms the other two grants were not disconnected.
  await pages[1].evaluate(async () => {
    await window.tab.scopedFetch("/__alpha/sign-out", { method: "POST", redirect: "manual",
      body: new URLSearchParams() });
  });
  assert.equal((await identity(pages[1])).status, 401);
  await pages[1].evaluate(() => window.tab.clearAfterConfirmedSignOut());
  assert.deepEqual(await identity(pages[0]), { status: 200, email: emails[0] });
  assert.deepEqual(await identity(pages[2]), { status: 200, email: emails[2] });
  assert.deepEqual(calls.filter(c => c[0] === "disconnect"), [["disconnect", profiles.get(emails[1])]]);
  // Exercise the production navigation script, not just the standalone
  // helper. Fresh isolated context; these labels are synthetic and no real
  // portal grants are issued or inspected here.
  const production = await browser.newContext({ ignoreHTTPSErrors: true });
  await production.route("**/*", route => new URL(route.request().url()).origin === origin
    ? route.continue() : route.abort());
  const actualPages = [];
  for (const slot of slots) {
    const page = await production.newPage();
    actualPages.push(page);
    await page.goto(origin + "/fixture");
    await page.evaluate(value => sessionStorage.setItem("avensky.staging.tab-slot.v1", value), slot);
    await page.addScriptTag({ content: productionNavigation });
    assert.equal(await page.evaluate(() => window.avenskyPortalNavigation.ensureTabLease()), true);
  }
  // Native reload releases the old document lease, reacquires the same slot.
  await actualPages[0].reload();
  await actualPages[0].addScriptTag({ content: productionNavigation });
  assert.equal(await actualPages[0].evaluate(() => window.avenskyPortalNavigation.ensureTabLease()), true);
  const actualPopupPromise = actualPages[0].waitForEvent("popup");
  await actualPages[0].evaluate(() => { window.open("/fixture", "_blank"); });
  const actualPopup = await actualPopupPromise;
  await actualPopup.waitForLoadState();
  assert.equal(await actualPopup.evaluate(() => sessionStorage.getItem("avensky.staging.tab-slot.v1")), slots[0]);
  await actualPopup.addScriptTag({ content: productionNavigation });
  assert.equal(await actualPopup.evaluate(() => window.avenskyPortalNavigation.ensureTabLease()), false);
  let logoutRequests = 0;
  actualPopup.on("request", request => { if (request.url().includes("sign-out")) logoutRequests++; });
  assert.equal(await actualPopup.evaluate(async () => {
    try { await window.avenskyPortalNavigation.showSignIn(true); return false; }
    catch { return true; }
  }), true);
  assert.equal(logoutRequests, 0);
  for (let i = 0; i < 3; i++)
    assert.equal(await actualPages[i].evaluate(slot => window.avenskyPortalNavigation.hasTabLease(slot), slots[i]), true);
  await production.close();

});

