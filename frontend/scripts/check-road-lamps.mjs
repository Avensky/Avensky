// Node 24, frontend dependencies and a Playwright Chromium install.
// Same optional PLAYWRIGHT_MODULE_PATH, CHROMIUM_EXECUTABLE_PATH and
// CHROMIUM_ARGS_JSON environment variables as audit-vehicle-lighting.mjs.
// This reads actual framebuffer pixels from the lamp layer alone. Full-car
// occlusion, private source art and physical devices need separate checks.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { createServer } from "vite";

const { chromium } = createRequire(process.env.PLAYWRIGHT_MODULE_PATH || import.meta.url)("playwright");
const fixture = `<!DOCTYPE html><link rel="icon" href="data:,">
<script type="module">
  import * as three from "three";
  import { lensProfiles, lensGeometry } from "/src/vehicles/tools/roadLensData.ts";
  import { prepareRoadLampSurface } from "/src/vehicles/tools/roadLampSurface.ts";
  window.fixtures = { three, lensProfiles, lensGeometry, prepareRoadLampSurface };
</script>`;
const vite = await createServer({
  root: fileURLToPath(new URL("../", import.meta.url)), configFile: false, publicDir: false,
  optimizeDeps: { noDiscovery: true, include: ["three"] },
  server: { host: "127.0.0.1", port: 0, watch: null },
  plugins: [{
    name: "isolated-lamp-test",
    configureServer(server) {
      server.middlewares.use("/lamps.html", (_, res, next) => {
        server.transformIndexHtml("/lamps.html", fixture).then(html => {
          res.setHeader("Content-Type", "text/html");
          res.end(html);
        }, next);
      });
    },
  }],
});
let browser;
try {
  await vite.listen();
  browser = await chromium.launch({
    headless: true,
    executablePath: process.env.CHROMIUM_EXECUTABLE_PATH,
    args: JSON.parse(process.env.CHROMIUM_ARGS_JSON || "[]"),
  });
  const page = await browser.newPage(), errors = [];
  page.on("pageerror", error => errors.push(error.message));
  page.on("console", msg => { if (msg.type() === "error") errors.push(msg.text()); });
  await page.goto(vite.resolvedUrls.local[0] + "lamps.html");
  await page.waitForFunction(() => window.fixtures);
  const rows = await page.evaluate(() => {
    const { three: T, lensProfiles, lensGeometry, prepareRoadLampSurface } = window.fixtures;
    const renderer = new T.WebGLRenderer({ alpha: true });
    renderer.setSize(600, 400);
    const gl = renderer.getContext(), buffer = new Uint8Array(600 * 400 * 4);
    // Cut off the opposite end of the car. Otherwise, the front lights
    // shine straight through the empty body volume in the rear test.
    const camera = new T.OrthographicCamera(-1.4, 1.4, .94, -.94, .1, 6);
    const scene = new T.Scene(), results = [];
    // Exercise the dynamically measured branch using only the Supra's
    // primary faces. Do not allow its dedicated turn lamps to pass this test.
    const measured = lensGeometry(lensProfiles.supra);
    measured.setIndex([...measured.index.array].filter(i =>
      [1, 4, 5].includes(measured.attributes.lensRole.getX(i))));
    for (const [id, profile] of Object.entries({ ...lensProfiles, measured })) {
      const lamp = prepareRoadLampSurface(profile, 1);
      const mesh = new T.InstancedMesh(lamp.geometry, lamp.material, 1);
      scene.add(mesh);
      const height = .65 + (profile.floor ?? 0);
      function sample(front, mode, brake = 0, left = 0, right = 0) {
        lamp.state.setXYZW(0, mode, brake, left, right);
        if (id === "ae86") lamp.lift.setX(0, mode ? -Math.PI / 3 : 0);
        lamp.upload();
        camera.position.set(0, height, front ? 6 : -6);
        camera.lookAt(0, height, 0);
        renderer.render(scene, camera);
        gl.readPixels(0, 0, 600, 400, gl.RGBA, gl.UNSIGNED_BYTE, buffer);
        let red = 0;
        for (let i = 0; i < buffer.length; i += 4) red += buffer[i] * buffer[i + 3];
        return red;
      }
      for (const front of [true, false]) {
        results.push({ id, front, off: sample(front, 0), low: sample(front, 1),
          high: sample(front, 2), brake: sample(front, 0, 1), left: sample(front, 0, 0, 2),
          right: sample(front, 0, 0, 0, 2), both: sample(front, 0, 0, 2, 2) });
      }
      scene.remove(mesh);
      mesh.dispose();
      lamp.dispose();
    }
    renderer.dispose();
    return results;
  });
  assert.deepEqual(errors, []);
  for (const { id, front, off, low, high, brake, left, right, both } of rows) {
    const end = id + (front ? " front" : " rear");
    assert.equal(off, 0, end + " off");
    assert.ok(low > 0 && high > 0, end + " running lights");
    assert.ok(front ? brake === 0 : brake > low, end + " service brake");
    assert.ok(left > 0 && right > 0 && both > Math.max(left, right), end + " signals");
  }
  console.log("Passed front and rear lamp renders for", rows.filter(r => r.front).map(r => r.id).join(", "));
} finally {
  await browser?.close();
  await vite.close();
}
