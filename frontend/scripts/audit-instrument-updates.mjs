// Repeatable browser workload for the four BRZ faces. Run this script against
// both checkouts with the same Chromium. No vehicle files or live session needed.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { build } from 'vite';

const root = fileURLToPath(new URL('../', import.meta.url));
const entry = 'instrument-replay';
const result = await build({
  configFile: false, root, logLevel: 'error',
  define: { 'process.env.NODE_ENV': '"production"' },
  plugins: [{
    name: entry,
    resolveId(id) { if (id === entry || id === resolve(root, entry)) return '\0' + entry; },
    load(id) {
      if (id !== '\0' + entry) return;
      return `
        import { BufferGeometry, Float32BufferAttribute, Group, HemisphereLight, Matrix4, Mesh, PerspectiveCamera, Scene, ShaderLib, Vector3, WebGLRenderer } from 'three';
        import { prepareBrzInstruments } from '/src/vehicles/cockpit/brzInstruments';
        import { prepareBrzInstrumentDetail } from '/src/vehicles/cockpit/brzInstrumentDetail';
        import { prepareRacingGauges } from '/src/vehicles/cockpit/racingGauges';
        window.parts = { BufferGeometry, Float32BufferAttribute, Group, HemisphereLight, Matrix4, Mesh, PerspectiveCamera, Scene, ShaderLib,
          Vector3, WebGLRenderer, prepareBrzInstruments, prepareBrzInstrumentDetail, prepareRacingGauges };
      `;
    },
  }],
  build: { write: false, minify: false, target: 'esnext', lib: { entry, formats: ['iife'], name: 'replay' } },
});
const script = (Array.isArray(result) ? result[0] : result).output.find(item => item.isEntry).code;
const modules = process.env.CODEX_PRIMARY_RUNTIME_NODE_MODULES;
const { chromium } = await import(modules ? pathToFileURL(resolve(modules, 'playwright/index.mjs')).href : 'playwright');
const browser = await chromium.launch({ executablePath: process.env.CHROME_BIN,
  args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--disable-dev-shm-usage'] });
try {
  console.log('Chromium', browser.version());
  const scenarios = ['cruise', 'steer', 'look', 'mirrors', 'mirrors-render', 'analog', 'pods-road', 'pods-turn'];
  const selected = process.argv[2];
  if (selected && !scenarios.includes(selected)) throw Error('Unknown replay ' + selected);
  for (const scenario of selected ? [selected] : scenarios) {
    const page = await browser.newPage({ viewport: { width: 844, height: 390 }, timezoneId: 'UTC' });
    await page.addScriptTag({ content: script });
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Performance.enable');
    const layouts = async () => (await cdp.send('Performance.getMetrics')).metrics.find(m => m.name === 'LayoutCount').value;
    await page.evaluate(() => {
      document.body.style.cssText = 'margin:0;overflow:hidden';
      return document.body.offsetHeight;
    });
    const before = await layouts();
    const { atlas, placements, podArt, ...counts } = await page.evaluate(replay, scenario);
    counts.layouts = await layouts() - before;
    await cdp.detach();
    assert.equal(counts.frames, 180);
    if (scenario.startsWith('mirrors')) {
      assert.equal(counts.outsideFrames, 51);
      assert.equal(counts.returns, 1); // The asymmetric driving view fully loses the cluster on one side.
    }
    assert.ok(counts.placementsShown > 0 && counts.mipmaps === counts.printUploads + counts.uploads + counts.podUploads);
    if (scenario.startsWith('pods-')) assert.ok(counts.podUploads && counts.podDraws && counts.podTriangles);
    else {
      assert.ok(counts.uploads > 0, 'no live readings reached the GPU');
      assert.equal(counts.printUploads, 1, 'constant calibration must upload the printed face only once');
    }
    // At extreme yaw Chromium rounds the perspective terms on CSS readback.
    // Also verify the full precision values actually sent to the browser.
    assert.ok(counts.maxLayoutErrorPx < .1, 'browser bounds mismatch ' + counts.maxLayoutErrorPx);
    assert.ok(counts.maxSubmittedErrorPx < 1e-6, 'submitted corner mismatch ' + counts.maxSubmittedErrorPx);
    const readbackLimit = scenario.startsWith('mirrors') || scenario === 'pods-turn' ? .07 : .05;
    assert.ok(counts.maxCornerErrorPx < readbackLimit, 'CSS readback mismatch ' + counts.maxCornerErrorPx);
    const digest = data => createHash('sha256').update(data).digest('hex');
    console.log(scenario, JSON.stringify({ ...counts, pixels: digest(atlas), geometry: digest(placements), podPixels: digest(podArt) }));
    await page.close();
  }
} finally { await browser.close(); }

// Count assignments separately from browser layout. Check the actual texture
// traffic via Three's normal initialization path without drawing the world.
function replay(scenario) {
  const { BufferGeometry, Float32BufferAttribute, Group, HemisphereLight, Matrix4, Mesh, PerspectiveCamera, Scene, ShaderLib, Vector3, WebGLRenderer,
    prepareBrzInstruments, prepareBrzInstrumentDetail, prepareRacingGauges } = window.parts;
  Date.now = () => Date.UTC(2026, 0, 1, 12, 30);
  const model = new Group(), geometry = new BufferGeometry(), positions = [];
  for (let i = 0; i < 144; i++) positions.push(-.49377 + .26515 * (i % 12) / 11, .70341 + .11723 * Math.floor(i / 12) / 11, -.482);
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  const mesh = new Mesh(geometry);
  mesh.name = 'Mesh127__Color_A08_5_0'; mesh.rotation.y = Math.PI; mesh.position.z = -.04;
  model.add(mesh);
  const cluster = prepareBrzInstruments(model), pods = prepareRacingGauges(model);
  const drawPods = scenario.startsWith('pods-');
  const scene = new Scene();
  scene.add(model, new HemisphereLight(0xffffff, 0x999999, 2));
  mesh.visible = !drawPods;
  const faces = [cluster.face, ...pods.faces], counts = { frames: 180, projections: 0, corners: 0, pointTransforms: 0,
    matrixProducts: 0, styles: 0, printUploads: 0, uploads: 0, mipmaps: 0, placementsShown: 0, paints: 0,
    sizeWrites: 0, clipWrites: 0, maxLayoutErrorPx: 0,
    podDraws: 0, podTriangles: 0, podUploads: 0, podPaints: 0, hiddenPodPaints: 0, hiddenPodFrames: 0,
    outsideFrames: 0, outsidePaints: 0, outsideUploads: 0, returns: 0, meshDraws: 0 };
  const placements = [];
  const reference = faces.map(face => face.corners.map(point => point.clone()));
  let maxCornerErrorPx = 0, maxSubmittedErrorPx = 0;
  const submitted = new Map();
  // Count a face once even when it can be rejected at the first corner.
  // Scope Three's operation counts to the detail projection, excluding the
  // independent geometry check, vehicle movement and texture work.
  let frame = -1, projecting = false;
  for (const [prototype, method, key] of [[Vector3.prototype, 'applyMatrix4', 'pointTransforms'],
    [Matrix4.prototype, 'multiplyMatrices', 'matrixProducts']]) {
    const original = prototype[method];
    prototype[method] = function (...args) {
      if (projecting) counts[key]++;
      return original.apply(this, args);
    };
  }
  for (const face of faces) {
    let lastFrame = -1;
    for (const corner of face.corners) {
      const x = corner.x;
      Object.defineProperty(corner, 'x', { get() {
        if (projecting) {
          if (lastFrame !== frame) { lastFrame = frame; counts.projections++; }
          counts.corners++;
        }
        return x;
      } });
    }
    const style = face.canvas.style;
    const box = {};
    submitted.set(face.canvas, box);
    Object.defineProperty(face.canvas, 'style', { value: new Proxy(style, {
      set(target, key, value) {
        if (key === 'transform' || key === 'width' || key === 'height' || key === 'display') counts.styles++;
        if (key === 'clipPath') counts.clipWrites++;
        if (key === 'width' || key === 'height') counts.sizeWrites++;
        if (key === 'transform') box.matrix = new DOMMatrix(value.slice(9, -1).split(',').map(Number));
        if (key === 'width' || key === 'height') box[key] = parseFloat(value);
        target[key] = value;
        return true;
      },
    }) });
  }
  const detail = prepareBrzInstrumentDetail(cluster.face, pods.faces);
  const renderer = new WebGLRenderer(), gl = renderer.getContext();
  if (drawPods) renderer.setSize(844, 390);
  // The CSS composite is never uploaded. Track both textures used in the
  // physical draw, including replacement of the live sampler on density changes.
  const shader = { fragmentShader: ShaderLib.basic.fragmentShader, uniforms: {} };
  mesh.material.onBeforeCompile(shader, renderer);
  const live = shader.uniforms.brzLive;
  const podCanvases = new Set(pods.faces.map(pod => pod.canvas));
  for (const method of ['texImage2D', 'texSubImage2D', 'generateMipmap']) {
    const original = gl[method].bind(gl);
    gl[method] = (...args) => {
      if (method === 'generateMipmap') counts.mipmaps++;
      else if (args.at(-1) === mesh.material.map.image) counts.printUploads++;
      else if (args.at(-1) === live.value.image) counts.uploads++;
      else if (podCanvases.has(args.at(-1))) counts.podUploads++;
      return original(...args);
    };
  }
  // Independent of the runtime box. Require every vertex to lie beyond
  // a common clip plane before exempting a frame from the artwork hash.
  const clip = new Matrix4();
  function outsideCamera(camera, target = mesh) {
    const vertices = target.geometry.getAttribute('position').array;
    const e = clip.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).multiply(target.matrixWorld).elements;
    let planes = 63;
    for (let j = 0; j < vertices.length && planes; j += 3) {
      const x = vertices[j], y = vertices[j + 1], z = vertices[j + 2];
      const at = r => x * e[r] + y * e[4 + r] + z * e[8 + r] + e[12 + r];
      const w = at(3);
      for (let axis = 0; axis < 3; axis++) {
        const v = at(axis);
        if (v >= -w) planes &= ~(1 << (axis * 2));
        if (v <= w) planes &= ~(2 << (axis * 2));
      }
    }
    return planes !== 0;
  }
  let wasOutside = false;
  const size = { width: 844, height: 390 }, eye = [.36, .988, -.105];
  const camera = new PerspectiveCamera(scenario === 'analog' ? 27 : 75, size.width / size.height, .05, 100);
  camera.setViewOffset(844, 390, 228, 0, 844, 390);
  const atlas = document.createElement('canvas'), ctx = atlas.getContext('2d');
  const pixel = new Uint8Array(4);
  const art = document.createElement('canvas'), artContext = art.getContext('2d');
  art.width = 15 * 3 * 64; art.height = 12 * 64;
  atlas.width = 15 * 240; atlas.height = 12 * 120;
  const data = { signal: 'live', engineOn: true, gear: 3, cockpitMask: 192, vehicleMask: 0,
    absEnabled: true, tcsEnabled: true, tempC: 93, fuelLiters: 34, boostFraction: .74, conditionFraction: .92,
    config: { minTempC: 40, criticalC: 130, overheatC: 110, fuelCapacityLiters: 50, clusterFields: 16383 } };
  const options = { units: 'kmh', brightness: 1, highContrast: false, combatAllowed: false };
  for (let i = 0; i < counts.frames; i++) {
    const sample = Math.floor(i / 3); // 20 telemetry updates per 60 presented frames
    const steer = scenario === 'steer' && i >= 45 && i < 135 ? .45 : 0;
    data.speedKph = scenario === 'steer' ? 60 + sample : 90 + sample % 10 / 10;
    data.rpm = scenario === 'steer' ? 2500 + sample * 25 : 3000;
    data.cockpitMask = scenario === 'look' && i >= 90 ? 208 : 192;
    model.position.set(-57 + i * .18, .43, -270 + i * .34);
    model.rotation.y = i * .003; model.updateMatrixWorld(true);
    camera.position.copy(model.localToWorld(new Vector3(...eye)));
    camera.lookAt(model.localToWorld(new Vector3(.36, scenario === 'analog' ? .76 : .842, .44)));
    if (scenario === 'look') camera.rotateY(.72 * Math.sin(i / 28));
    if (scenario.startsWith('mirrors') || scenario === 'pods-turn') camera.rotateY(1.4 * Math.sin(2 * Math.PI * i / (counts.frames - 1)));
    camera.updateMatrixWorld(true);
    if (scenario === 'pods-turn') {
      // Exercise independent updates, boost badge and all three physical needles.
      data.boostFraction = 1 - sample / 65;
      data.boostActive = sample % 9 < 4;
      data.ultimateFraction = sample / 60;
      options.combatAllowed = true;
      options.health = { hp: 100 - sample, max: 100 };
    }
    frame = i; projecting = true;
    options.compact = detail.project ? detail.project(model, camera, size)
      : detail.update(model, camera, size, document.body, eye, steer, .051, true);
    projecting = false;
    const versions = pods.faces.map(pod => pod.material.map.version);
    pods.update(data, options, detail);
    if (drawPods) {
      renderer.render(scene, camera);
      counts.podDraws += renderer.info.render.calls;
      counts.podTriangles += renderer.info.render.triangles;
    }
    for (const [j, pod] of pods.faces.entries()) {
      const paints = pod.material.map.version - versions[j];
      counts.podPaints += paints;
      if (outsideCamera(camera, pod.face)) {
        counts.hiddenPodFrames++;
        counts.hiddenPodPaints += paints;
      } else {
        artContext.drawImage(pod.canvas, (i % 15 * 3 + j) * 64, Math.floor(i / 15) * 64, 64, 64);
      }
    }
    const outside = outsideCamera(camera);
    const texture = live.value, version = texture.version, uploads = counts.uploads;
    if (detail.clusterInView !== false) cluster.update(data, options);
    else if (!outside) throw Error('Skipped a potentially visible face at frame ' + i);
    detail.show?.(document.body, eye, steer, .051);
    // The original probe forces initialization. Also measure normal Three
    // culling and deferred uploads by rendering just the instrument mesh.
    if (scenario === 'mirrors-render') {
      renderer.render(mesh, camera);
      counts.meshDraws += renderer.info.render.calls;
    } else if (!drawPods) {
      renderer.initTexture(mesh.material.map);
      renderer.initTexture(live.value);
    }
    const painted = live.value !== texture || live.value.version !== version;
    if (painted) counts.paints++;
    if (outside) {
      counts.outsideFrames++;
      if (painted) counts.outsidePaints++;
      counts.outsideUploads += counts.uploads - uploads;
    } else {
      if (wasOutside) counts.returns++;
      ctx.drawImage(cluster.face.canvas, i % 15 * 240, Math.floor(i / 15) * 120, 240, 120);
    }
    wasOutside = outside;
    // Drain queued copies in bounded batches in this synchronous workload.
    // These are work counts, never frame-time measurements.
    if (i % 15 === 14) {
      gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
      ctx.getImageData(0, 0, 1, 1);
    }
    // Force one layout opportunity per simulated frame, never in the game.
    // A synchronous loop would otherwise coalesce the entire turn into one layout.
    void document.body.offsetHeight;
    for (const [index, { canvas }] of faces.entries()) {
      const style = canvas.style;
      if (style.display === 'none') { placements.push(null); continue; }
      counts.placementsShown++;
      // Raw CSS matrices may differ at floating point precision. Compare
      // each corner against a fresh point projection before rounding the log.
      const transform = new DOMMatrix(style.transform), box = submitted.get(canvas);
      const projected = [];
      placements.push(reference[index].map((corner, k) => {
        const point = transform.transformPoint({ x: k % 2 * parseFloat(style.width), y: (k >> 1) * parseFloat(style.height) });
        const x = point.x / point.w, y = point.y / point.w;
        const direct = corner.clone().applyMatrix4(model.matrixWorld).project(camera);
        const dx = (direct.x + 1) * size.width / 2, dy = (1 - direct.y) * size.height / 2;
        const raw = box.matrix.transformPoint({ x: k % 2 * box.width, y: (k >> 1) * box.height });
        maxSubmittedErrorPx = Math.max(maxSubmittedErrorPx, Math.hypot(raw.x / raw.w - dx, raw.y / raw.w - dy));
        maxCornerErrorPx = Math.max(maxCornerErrorPx, Math.hypot(x - dx, y - dy));
        projected.push([dx, dy]);
        return [Math.round(raw.x / raw.w * 100), Math.round(raw.y / raw.w * 100)];
      }));
      const rect = canvas.getBoundingClientRect();
      const xs = projected.map(p => p[0]), ys = projected.map(p => p[1]);
      counts.maxLayoutErrorPx = Math.max(counts.maxLayoutErrorPx,
        Math.abs(rect.left - Math.min(...xs)), Math.abs(rect.right - Math.max(...xs)),
        Math.abs(rect.top - Math.min(...ys)), Math.abs(rect.bottom - Math.max(...ys)));
    }
  }
  if (gl.getError() !== gl.NO_ERROR || gl.isContextLost()) throw Error('Invalid WebGL sample');
  detail.dispose(); pods.dispose(); cluster.dispose(); renderer.dispose();
  return { ...counts, maxCornerErrorPx, maxSubmittedErrorPx, atlas: atlas.toDataURL(), podArt: art.toDataURL(), placements: JSON.stringify(placements) };
}
