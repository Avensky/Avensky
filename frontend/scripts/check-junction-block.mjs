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
  // A second disposable project uses the same junction with its south arm
  // rotated 37 degrees. Request a slightly offset, misaligned street so the
  // plan must use the socket result for both the opening and its heading.
  await page.goto(origin + fixture);
  const radians = 37 * Math.PI / 180;
  let ends, drivewayId;
  for (const [index, { kit, cursor }] of placements.entries()) {
    const dz = cursor[2] - placements[0].cursor[2];
    const pose = [100 + dz * Math.sin(radians) + (index ? .5 : 0), cursor[1],
      placements[0].cursor[2] + dz * Math.cos(radians), index ? 38 : 37];
    await page.getByRole("combobox").selectOption(kit);
    for (const [i, label] of ["X (m)", "Y (m)", "Z (m)", "Rotation (°)"].entries())
      await page.getByLabel(label).fill(String(pose[i]));
    await page.getByRole("button", { name: "Preview on plan" }).tap();
    const line = page.locator('svg.layout-plan [aria-label="Driveway opening"]');
    if (index) {
      await line.waitFor({ state: "visible" });
      const before = await page.evaluate(() => window.junctionBlockTest.layout());
      await page.getByRole("button", { name: "Adjust placement" }).tap();
      await line.waitFor({ state: "detached" });
      assert.equal(await page.evaluate(() => window.junctionBlockTest.layout()), before);
      await page.getByRole("button", { name: "Preview on plan" }).tap();
      const detail = page.locator("[data-connection-id]");
      drivewayId = await detail.getAttribute("data-connection-id");
      assert.equal(await line.getAttribute("data-frontage-id"), drivewayId);
      assert.match(await detail.innerText(), /Y 4 · .*outward 127°/);
      ends = await line.evaluate(el => {
        const toPlan = el.ownerSVGElement.getScreenCTM().inverse().multiply(el.getScreenCTM());
        return [el.x1, el.x2].map(x => {
          const p = new DOMPoint(x.baseVal.value, 0).matrixTransform(toPlan);
          return [p.x, p.y];
        });
      });
    }
    await page.getByRole("button", { name: "Place scene" }).press("Enter");
    await page.getByRole("button", { name: "Preview on plan" }).waitFor();
    assert.equal(await line.count(), 0);
  }
  assert.equal(await page.evaluate(() => window.junctionBlockTest.save()), true);
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await page.getByRole("combobox").waitFor();
  const saved = JSON.parse(await page.evaluate(() => window.junctionBlockTest.layout()));
  const street = saved.objects.find(o => o.id + ":driveway" === drivewayId);
  assert.equal(street.yaw, 37);
  const walk = saved.objects.find(o => o.name === "Sidewalk · lowered entrance");
  const { columns, points } = walk.terrain;
  // Read the street-side ends of the two flat mesh rows from the saved
  // collision geometry, independent of the connection/marker calculation.
  const flatRows = points.filter((_, i) => i % columns === 0 &&
    points.slice(i, i + columns).every(p => Math.abs(walk.position[1] + p[1] * walk.size[1] - 4) < 1e-5));
  assert.equal(flatRows.length, 2);
  const angle = walk.yaw * Math.PI / 180;
  for (const [x,,z] of flatRows) {
    const wx = walk.position[0] + Math.cos(angle)*x*walk.size[0] + Math.sin(angle)*z*walk.size[2];
    const wz = walk.position[2] - Math.sin(angle)*x*walk.size[0] + Math.cos(angle)*z*walk.size[2];
    assert.ok(ends.some(([px,pz]) => Math.hypot(wx-px,wz-pz) < .001), "plan line must meet the saved curb within 1 mm");
  }
  assert.deepEqual(errors, []);
  console.log("PASS Chromium %s: reopened the original Junction Block and matched the rotated, snapped plan opening to both saved curb ends within 1 mm (%s).", browser.version(), drivewayId);
} finally {
  try { await browser?.close(); } finally { await rm(out, { recursive: true, force: true }); }
}
