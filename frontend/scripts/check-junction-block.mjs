// Run from frontend with Node 24 and Playwright Chromium.
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { build, loadConfigFromFile } from "vite";
import { placements } from "../tests/fixtures/junctionBlock.mjs";

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE
  ? pathToFileURL(resolve(process.env.PLAYWRIGHT_MODULE)).href : "playwright");
const { config } = await loadConfigFromFile({ command: "serve", mode: "development" }, resolve("vite.config.ts"));
const out = await mkdtemp(join(tmpdir(), "junction-block-"));
const fixture = "/tests/fixtures/junction-block.html";
let browser;
try {
  await build({
    configFile: false, define: config.define, logLevel: "error",
    plugins: [{ name: "isolated-editor", resolveDynamicImport() {
      return { id: "./unmounted-scene.js", external: true };
    } }],
    build: { target: "esnext", copyPublicDir: false, outDir: out, rollupOptions: { input: resolve("." + fixture) } },
  });
  browser = await chromium.launch({ executablePath: process.env.CHROME_BIN });
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true, serviceWorkers: "block" });
  const origin = "http://127.0.0.1";
  const errors = [];
  page.on("pageerror", error => { errors.push(error.message); console.error(error.message); });
  await page.route("**/*", route => {
    const url = new URL(route.request().url());
    if (url.origin !== origin || !(url.pathname === fixture || /^\/assets\/[\w.-]+$/.test(url.pathname))) return route.abort();
    return route.fulfill({ path: join(out, url.pathname) });
  });
  await page.goto(origin + fixture);
  for (const { kit, cursor } of placements) {
    await page.getByRole("combobox").selectOption(kit);
    for (const [i, label] of ["X (m)", "Y (m)", "Z (m)"].entries()) await page.getByLabel(label).fill(String(cursor[i]));
    const canvas = page.getByRole("img", { name: /arrangement/ });
    assert.ok(await canvas.evaluate(c => {
      const pixels = c.getContext("2d").getImageData(0, 0, c.width, c.height).data;
      return new Set(new Uint32Array(pixels.buffer)).size > 1;
    }), "geometry portrait must draw");
    await page.getByRole("button", { name: "Preview on plan" }).tap();
    await page.getByRole("button", { name: "Place scene" }).press("Enter");
    await page.getByRole("button", { name: "Preview on plan" }).waitFor();
  }
  const expected = await page.evaluate(() => window.junctionBlockTest.expected());
  const bay = JSON.parse(expected).objects.find(o => o.id === "scene-street-access-2-1-7");
  assert.deepEqual(bay.position, [112.01, 4.008, 487.9]);
  assert.equal(await page.evaluate(() => window.junctionBlockTest.layout()), expected);
  assert.equal(await page.evaluate(() => window.junctionBlockTest.save()), true);
  // Require the reopen to succeed without any localStorage fallback.
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await page.getByRole("combobox").waitFor();
  assert.equal(await page.evaluate(() => window.junctionBlockTest.layout()), expected);
  assert.deepEqual(errors, []);
  console.log("PASS Chromium %s: placed both kits, saved and reopened the exact Junction Block from IndexedDB.", browser.version());
} finally {
  try { await browser?.close(); } finally { await rm(out, { recursive: true, force: true }); }
}
