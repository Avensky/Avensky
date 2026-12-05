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
        import { BufferGeometry, Float32BufferAttribute, Group, Mesh, PerspectiveCamera, Vector3, WebGLRenderer } from 'three';
        import { prepareBrzInstruments } from '/src/vehicles/cockpit/brzInstruments';
        import { prepareBrzInstrumentDetail } from '/src/vehicles/cockpit/brzInstrumentDetail';
        import { prepareRacingGauges } from '/src/vehicles/cockpit/racingGauges';
        window.parts = { BufferGeometry, Float32BufferAttribute, Group, Mesh, PerspectiveCamera,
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
  for (const scenario of ['cruise', 'steer', 'look', 'analog']) {
    const page = await browser.newPage({ viewport: { width: 844, height: 390 }, timezoneId: 'UTC' });
    await page.addScriptTag({ content: script });
    const { atlas, placements, ...counts } = await page.evaluate(replay, scenario);
    assert.equal(counts.frames, 180);
    assert.ok(counts.uploads > 0 && counts.placementsShown > 0 && counts.mipmaps === counts.uploads);
    assert.ok(counts.maxCornerErrorPx < .05, 'corner mismatch ' + counts.maxCornerErrorPx);
    const digest = data => createHash('sha256').update(data).digest('hex');
    console.log(scenario, JSON.stringify({ ...counts, pixels: digest(atlas), geometry: digest(placements) }));
    await page.close();
  }
} finally { await browser.close(); }

// Count assignments separately from browser layout. Check the actual texture
// traffic via Three's normal initialization path without drawing the world.
function replay(scenario) {
  const { BufferGeometry, Float32BufferAttribute, Group, Mesh, PerspectiveCamera, Vector3, WebGLRenderer,
    prepareBrzInstruments, prepareBrzInstrumentDetail, prepareRacingGauges } = window.parts;
  Date.now = () => Date.UTC(2026, 0, 1, 12, 30);
  const model = new Group(), geometry = new BufferGeometry(), positions = [];
  for (let i = 0; i < 144; i++) positions.push(-.49377 + .26515 * (i % 12) / 11, .70341 + .11723 * Math.floor(i / 12) / 11, -.482);
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  const mesh = new Mesh(geometry);
  mesh.name = 'Mesh127__Color_A08_5_0'; mesh.rotation.y = Math.PI; mesh.position.z = -.04;
  model.add(mesh);
  const cluster = prepareBrzInstruments(model), pods = prepareRacingGauges(model);
  const faces = [cluster.face, ...pods.faces], counts = { frames: 180, projections: 0, styles: 0, uploads: 0, mipmaps: 0, placementsShown: 0 };
  const placements = [];
  const reference = faces.map(face => face.corners.map(point => point.clone()));
  let maxCornerErrorPx = 0;
  for (const face of faces) {
    const first = face.corners[0], x = first.x;
    Object.defineProperty(first, 'x', { get() { counts.projections++; return x; } });
    const style = face.canvas.style;
    Object.defineProperty(face.canvas, 'style', { value: new Proxy(style, {
      set(target, key, value) {
        if (key === 'transform' || key === 'width' || key === 'height' || key === 'display') counts.styles++;
        target[key] = value;
        return true;
      },
    }) });
  }
  const detail = prepareBrzInstrumentDetail(cluster.face, pods.faces);
  const renderer = new WebGLRenderer(), gl = renderer.getContext();
  for (const method of ['texImage2D', 'texSubImage2D', 'generateMipmap']) {
    const original = gl[method].bind(gl);
    gl[method] = (...args) => {
      if (method === 'generateMipmap') counts.mipmaps++;
      else if (args.at(-1) === cluster.face.canvas) counts.uploads++;
      return original(...args);
    };
  }
  const size = { width: 844, height: 390 }, eye = [.36, .988, -.105];
  const camera = new PerspectiveCamera(scenario === 'analog' ? 27 : 75, size.width / size.height, .05, 100);
  camera.setViewOffset(844, 390, 228, 0, 844, 390);
  const atlas = document.createElement('canvas'), ctx = atlas.getContext('2d');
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
    camera.updateMatrixWorld(true);
    pods.update(data, options);
    options.compact = detail.project ? detail.project(model, camera, size)
      : detail.update(model, camera, size, document.body, eye, steer, .051, true);
    cluster.update(data, options);
    detail.show?.(document.body, eye, steer, .051);
    renderer.initTexture(mesh.material.map);
    ctx.drawImage(cluster.face.canvas, i % 15 * 240, Math.floor(i / 15) * 120, 240, 120);
    for (const [index, { canvas }] of faces.entries()) {
      const style = canvas.style;
      if (style.display === 'none') { placements.push(null); continue; }
      counts.placementsShown++;
      // Raw CSS matrices may differ at floating point precision. Compare
      // each corner against a fresh point projection before rounding the log.
      const transform = new DOMMatrix(style.transform);
      placements.push(reference[index].map((corner, k) => {
        const point = transform.transformPoint({ x: k % 2 * parseFloat(style.width), y: (k >> 1) * parseFloat(style.height) });
        const x = point.x / point.w, y = point.y / point.w;
        const direct = corner.clone().applyMatrix4(model.matrixWorld).project(camera);
        maxCornerErrorPx = Math.max(maxCornerErrorPx, Math.hypot(x - (direct.x + 1) * size.width / 2,
          y - (1 - direct.y) * size.height / 2));
        return [Math.round(x * 100), Math.round(y * 100)];
      }));
    }
  }
  if (gl.getError() !== gl.NO_ERROR || gl.isContextLost()) throw Error('Invalid WebGL sample');
  detail.dispose(); pods.dispose(); cluster.dispose(); renderer.dispose();
  return { ...counts, maxCornerErrorPx, atlas: atlas.toDataURL(), placements: JSON.stringify(placements) };
}
