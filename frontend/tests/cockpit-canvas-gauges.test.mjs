import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import path from "node:path";
import { BoxGeometry, BufferGeometry, CylinderGeometry, Float32BufferAttribute, Group, Matrix4, Mesh, MeshBasicMaterial, PerspectiveCamera, ShaderLib, TorusGeometry, Vector3 } from "three";
import { VehicleFlags } from "../src/store/input/protocol/inputMasks.ts";
import { ClusterFlags } from "../src/store/telemetry/clusterMasks.ts";

// The source uses the bundler's extensionless imports. Resolve only that small
// TypeScript dependency chain with Node's native loader; no Vite/DOM/GPU server.
const sourceResolver = registerHooks({
  resolve(specifier, context, next) {
    return next(specifier.startsWith(".") && !path.extname(specifier) ? `${specifier}.ts` : specifier, context);
  },
});
let prepareBrzInstrumentDetail, prepareBrzClusterButtons, createBrzTrip, usePreferencesStore;
let prepareRacingGauges, racingGaugeReadings, RACING_GAUGE_LAYOUT, prepareBrzInstruments, prepareNativeConsole, NATIVE_CONSOLE_REGIONS, createNativeConsoleNavigation;
try {
  ({ prepareRacingGauges, racingGaugeReadings, RACING_GAUGE_LAYOUT } = await import("../src/vehicles/cockpit/racingGauges.ts"));
  ({ prepareBrzClusterButtons, createBrzTrip } = await import("../src/vehicles/cockpit/brzClusterButtons.ts"));
  ({ usePreferencesStore } = await import("../src/store/preferences/preferencesStore.ts"));
  ({ prepareBrzInstrumentDetail } = await import("../src/vehicles/cockpit/brzInstrumentDetail.ts"));
  ({ prepareBrzInstruments } = await import("../src/vehicles/cockpit/brzInstruments.ts"));
  ({ prepareNativeConsole, NATIVE_CONSOLE_REGIONS } = await import("../src/vehicles/cockpit/nativeConsole.ts"));
  ({ createNativeConsoleNavigation } = await import("../src/vehicles/cockpit/nativeConsoleNavigation.ts"));
} finally {
  sourceResolver.deregister();
}

function canvasDocument(t) {
  const previous = Object.getOwnPropertyDescriptor(globalThis, "document");
  const canvases = [];
  Object.defineProperty(globalThis, "document", { configurable: true, writable: true, value: {
    createElement(tag) {
      assert.equal(tag, "canvas");
      let sx = 1, sy = 1, tx = 0, ty = 0;
      const position = (x, y) => [x * sx + tx, y * sy + ty];
      const gradients = [];
      function gradient(kind) {
        const stops = [];
        const paint = { kind, stops, addColorStop(offset, color) { stops.push([offset, color]); } };
        gradients.push(paint);
        return paint;
      }
      const context = {
        gradients,
        createLinearGradient() { return gradient("linear"); },
        createRadialGradient() { return gradient("radial"); },
        text: [], strokes: [], fills: [], path: [], arcPath: null,
        clears: 0,
        clearRect() { this.clears++; this.text = []; this.strokes = []; this.fills = []; },
        resetTransform() { sx = sy = 1; tx = ty = 0; },
        setTransform(a, b, c, d, e, f) {
          assert.equal(b, 0); assert.equal(c, 0);
          sx = a; sy = d; tx = e; ty = f;
        },
        drawImage(image) {
          this.text = [...image.context.text];
          this.strokes = [...image.context.strokes];
          this.fills = [...image.context.fills];
        },
        fillRect(x, y, width, height) {
          if (x === 0 && y === 0 && width === canvas.width && height === canvas.height) this.clearRect();
        },
        beginPath() { this.path = []; this.arcPath = null; },
        moveTo(x, y) { this.path.push(position(x, y)); },
        lineTo(x, y) { this.path.push(position(x, y)); },
        arc(x, y, radius, start, end) {
          const [cx, cy] = position(x, y);
          this.arcPath = { x: cx, y: cy, radius: radius * sx, ry: radius * sy, start, end };
        },
        fill() { if (this.arcPath) this.fills.push({ color: this.fillStyle, ...this.arcPath }); },
        stroke() { this.strokes.push({ color: this.strokeStyle, width: this.lineWidth, path: [...this.path], ...this.arcPath }); },
        strokeText() {},
        fillText(value, localX, localY, maxWidth) {
          const [x, y] = position(localX, localY);
          this.text.push({ value, x, y, localX, localY, font: this.font, color: this.fillStyle, maxWidth });
        },
        turns: [], rotate(a) { this.turns.push(a); }, translate() {},
        save() {}, restore() {}, rect() {}, clip() {}, closePath() {},
      };
      const canvas = { width: 0, height: 0, context, getContext() { return context; } };
      context.canvas = canvas; // Real 2D contexts expose their owning canvas.
      canvases.push(canvas);
      return canvas;
    },
  } });
  const originalImage = Object.getOwnPropertyDescriptor(globalThis, "Image");
  // SVG images are not decoded in the Node canvas mock; fallback labels remain.
  Object.defineProperty(globalThis, "Image", { configurable: true, writable: true, value: class MockImage {} });
  t.after(() => {
    if (originalImage) Object.defineProperty(globalThis, "Image", originalImage);
    else delete globalThis.Image;
    if (previous) Object.defineProperty(globalThis, "document", previous);
    else delete globalThis.document;
  });
  return canvases;
}

const live = (patch = {}) => ({
  signal: "live", vehicleId: "BRZ", engineOn: true, instrumentPower: undefined,
  speedKph: 96.56064, rpm: 3000, gear: 3, fuelLiters: 25, tempC: 97,
  conditionFraction: .82, ultimateFraction: .7, boostFraction: .5, boostActive: false,
  resourceMask: 0, cabinMask: 0, cockpitMask: 192, clusterMask: 0,
  vehicleMask: 0, absEnabled: true, tcsEnabled: true,
  config: { minTempC: 40, overheatC: 110, criticalC: 130, fuelCapacityLiters: 50, clusterFields: 8191 },
  ...patch,
});
const gaugeOptions = { placement: "console", combatAllowed: true, health: { hp: 42, max: 100 }, brightness: .8, visible: true };
const words = (canvas) => canvas.context.text.map(({ value }) => value);
const needle = (rig, kind) => rig.group.getObjectByName(`racing-gauge-${kind}-needle`);

test("four physical pods adapt to confirmed road and combat telemetry", (t) => {
  const canvases = canvasDocument(t), root = new Group(), rig = prepareRacingGauges(root);
  t.after(() => rig.dispose());
  rig.update(live(), gaugeOptions);
  assert.ok(words(canvases[0]).includes("NOS"));
  assert.ok(words(canvases[0]).includes("50%"));
  assert.ok(words(canvases[1]).includes("HP"));
  assert.ok(words(canvases[1]).includes("42%"));
  assert.ok(words(canvases[2]).includes("ULT"));
  assert.ok(words(canvases[2]).includes("70%"));
  assert.ok(["nos", "hp", "ult", "temp"].every(kind => needle(rig, kind).visible));
  const idleLabel = canvases[0].context.text[0].color;
  const angle = needle(rig, "hp").rotation.z;
  rig.update(live({ tempC: 118, conditionFraction: .1, boostFraction: .25, boostActive: true }), gaugeOptions);
  assert.equal(needle(rig, "hp").rotation.z, angle, "temperature and condition cannot overwrite combat HP");
  assert.ok(words(canvases[0]).includes("25%"));
  assert.notEqual(canvases[0].context.text[0].color, idleLabel, "the NOS badge inverts while boosting");
  assert.equal(canvases[0].context.fills.at(-1).color, idleLabel);
  rig.update(live(), { ...gaugeOptions, health: null });
  assert.equal(needle(rig, "hp").visible, false, "missing match HP must not fall back to condition");
  assert.ok(words(canvases[1]).includes("—"));
  rig.update(live(), { ...gaugeOptions, combatAllowed: false });
  assert.deepEqual(words(canvases[1]), ["COND", "82%", "0", "100"]);
  assert.equal(racingGaugeReadings(live(), false).hpSource, "condition");
  assert.deepEqual(words(canvases[2]), ["FUEL", "50%", "E", "F"]);
  assert.deepEqual(words(canvases[3]), ["TEMP", "97°C", "40", "130"]);
  assert.equal(racingGaugeReadings(live(), false).ult, null);
  for (const kind of ["nos", "hp", "ult", "temp"])
    assert.equal(rig.group.getObjectByName(`racing-gauge-${kind}`).visible, true, "room capability never removes a physical pod");
});

test("fuel and coolant scale with the installed tank and thermal limits and never invent a reading", t => {
  const canvases = canvasDocument(t), rig = prepareRacingGauges(new Group());
  t.after(() => rig.dispose());
  const road = { ...gaugeOptions, combatAllowed: false };
  const config = { ...live().config, minTempC: 30, criticalC: 150, overheatC: 120, fuelCapacityLiters: 80 };
  rig.update(live({ config, tempC: 90, fuelLiters: 20 }), road);
  const fuel = canvases[2], temp = canvases[3];
  assert.deepEqual(words(fuel), ["FUEL", "25%", "E", "F"]);
  assert.deepEqual(words(temp), ["TEMP", "90°C", "30", "150"]);
  assert.equal(needle(rig, "temp").rotation.z, 0);
  assert.equal(needle(rig, "ult").rotation.z, Math.PI * .375);
  const paint = temp.context.clears;
  rig.update(live({ config, tempC: 90.2, fuelLiters: 20 }), road);
  assert.equal(temp.context.clears, paint, "sub-degree sweep reuses the dial");
  assert.ok(needle(rig, "temp").rotation.z < 0);
  rig.update(live({ config, tempC: 155, fuelLiters: 8 }), road);
  assert.equal(words(temp)[1], "155°C");
  assert.equal(needle(rig, "temp").rotation.z, -Math.PI * .75);
  assert.ok([temp, fuel].every(c => c.context.text[1].color === "#ff674f"));
  rig.update(live({ config: { ...config, fuelCapacityLiters: null }, tempC: null }), road);
  assert.ok([temp, fuel].every(c => words(c)[1] === "—"));
  assert.ok(["ult", "temp"].every(kind => !needle(rig, kind).visible));
  rig.update(live({ fuelLiters: 35 }), road);
  assert.ok(words(fuel).includes("70%"));
  rig.update(live(), gaugeOptions);
  assert.ok(words(fuel).includes("ULT"), "same numeric value must repaint when the source changes");
});

test("racing pod labels and full charge readings clear the pointer at the seated eye", (t) => {
  canvasDocument(t);
  const rig = prepareRacingGauges(new Group());
  t.after(() => rig.dispose());
  rig.update(live({ boostFraction: 1, ultimateFraction: 1 }), { ...gaugeOptions, health: { hp: 100, max: 100 } });
  for (const { kind, canvas, needle } of rig.faces) {
    assert.deepEqual(words(canvas).slice(0, 2), [kind.toUpperCase(), kind === "temp" ? "97°C" : "100%"]);
    const [label, reading] = canvas.context.text;
    const fontSize = text => Number(text.font.match(/(\d+)px/)[1]);
    const scale = 42 / canvas.width;
    assert.ok(fontSize(label) * scale >= 9 && fontSize(reading) * scale >= 13);
    assert.ok(label.y + 10 < reading.y - fontSize(reading) * .8, "the two lines have distinct baselines and a gap");
    const radius = canvas.width / 2;
    const pointerStart = needle.geometry.attributes.position.getY(0) * radius / RACING_GAUGE_LAYOUT.radius;
    for (const text of [label, reading]) {
      assert.equal(text.x, radius);
      const dy = Math.max(Math.abs(text.y - fontSize(text) * .8 - radius), Math.abs(text.y + 4 - radius));
      assert.ok(Math.hypot(text.maxWidth / 2, dy) < pointerStart, "even 100% fits inside the pointer sweep");
    }
  }
});

test("racing gauges blank stale or unavailable readings without losing display power continuity", (t) => {
  const canvases = canvasDocument(t), rig = prepareRacingGauges(new Group());
  t.after(() => rig.dispose());
  rig.update(live(), gaugeOptions);
  const material = rig.group.getObjectByName("racing-gauge-hp").children.find(mesh => mesh.material?.map).material;
  const lit = material.color.r;
  rig.update(live({ signal: "stale", instrumentPower: "running" }), gaugeOptions);
  assert.equal(material.color.r, lit);
  assert.ok(["nos", "hp", "ult", "temp"].every(kind => !needle(rig, kind).visible));
  assert.ok(canvases.every(canvas => words(canvas).includes("—")));
  rig.update(live({ signal: "stale", instrumentPower: undefined }), gaugeOptions);
  assert.ok(material.color.r < lit);
  rig.update(live({ engineOn: false }), gaugeOptions);
  assert.ok(canvases.every(canvas => words(canvas).includes("—")));
  rig.update(live({ ultimateFraction: null, boostFraction: Infinity, tempC: NaN }), { ...gaugeOptions, health: { hp: NaN, max: 100 } });
  assert.ok(["nos", "hp", "ult", "temp"].every(kind => !needle(rig, kind).visible));
  assert.equal(racingGaugeReadings(live(), true, { hp: 10, max: 0 }).hp, null);
  assert.equal(racingGaugeReadings(live(), true, { hp: 150, max: 100 }).hp, 1);
  rig.update(live({ engineOn: false, cabinMask: (1 << 14) | (2 << 10) }), gaugeOptions);
  assert.equal(needle(rig, "hp").visible, true, "confirmed ignition ON powers instruments before the engine runs");
});

test("two hardware draws retain the original tilted bodies, rings and independent mounting feet", t => {
  canvasDocument(t);
  const root = new Group();
  root.position.set(15, 2, -6);
  root.rotation.set(.1, .7, -.05);
  root.scale.setScalar(1.2);
  const rig = prepareRacingGauges(root);
  t.after(() => rig.dispose());
  const batches = rig.group.children.filter(item => item.isMesh);
  assert.equal(batches.length, 2);
  const [shells, rings] = batches;
  assert.equal(shells.material.roughness, .72);
  assert.equal(rings.material.roughness, .41);
  const compare = (mesh, parts) => {
    const { index, attributes } = mesh.geometry;
    let vertex = 0, offset = 0;
    for (const part of parts) {
      for (const key of ["position", "normal", "uv"]) {
        const actual = attributes[key], expected = part.attributes[key];
        for (let i = 0; i < expected.array.length; i++) {
          assert.ok(Math.abs(actual.array[vertex * actual.itemSize + i] - expected.array[i]) < 1e-6, key);
        }
      }
      for (const i of part.index.array) assert.equal(index.array[offset++], i + vertex);
      vertex += part.attributes.position.count;
      part.dispose();
    }
    assert.equal(vertex, attributes.position.count);
    assert.equal(offset, index.count);
  };
  const { deckY, footZ, slopeX, slopeZ } = RACING_GAUGE_LAYOUT;
  compare(shells, rig.faces.flatMap(({ face }, i) => {
    const pod = face.parent, x = pod.position.x, base = deckY[i] + .003;
    return [
      new BoxGeometry().scale(.042, .006, .04)
        .applyMatrix4(new Matrix4().makeShear(slopeX[i], 0, 0, 0, 0, slopeZ[i])).translate(x, deckY[i], footZ),
      new BoxGeometry().scale(.013, .865 - base, .017).translate(x, (.865 + base) / 2, footZ),
      new CylinderGeometry(.048, .043, .034, 48).rotateX(Math.PI / 2).translate(0, 0, -.017).applyMatrix4(pod.matrix),
    ];
  }));
  compare(rings, rig.faces.map(({ face }) => new TorusGeometry(.0468, .002, 8, 64).applyMatrix4(face.parent.matrix)));
  const visibleMeshes = () => {
    let count = 0;
    rig.group.traverseVisible(part => { if (part.isMesh) count++; });
    return count;
  };
  rig.update(live(), gaugeOptions);
  assert.equal(visibleMeshes(), 10);
  rig.update(live(), { ...gaugeOptions, combatAllowed: false });
  assert.equal(visibleMeshes(), 10);
  rig.update(live(), { ...gaugeOptions, visible: false });
  assert.equal(visibleMeshes(), 0);
});

test("a camera sweep skips only fully clipped hardware and repaints the latest reading on return", t => {
  const canvases = canvasDocument(t), root = new Group(), rig = prepareRacingGauges(root);
  for (const canvas of canvases) Object.assign(canvas, { style: {}, setAttribute() {}, remove() {} });
  const detail = prepareBrzInstrumentDetail(undefined, rig.faces);
  t.after(() => { detail.dispose(); rig.dispose(); });
  const camera = new PerspectiveCamera(75, 844 / 390, .05, 100);
  camera.setViewOffset(844, 390, 228, 0, 844, 390);
  camera.position.set(.36, .988, -.105);
  const hardware = rig.group.children.filter(part => part.isMesh);
  const versions = hardware.map(part => part.geometry.attributes.position.version);
  let trimmed = false, away = false, firstReturn = false;
  const point = new Vector3();
  for (let i = 0; i <= 60; i++) {
    camera.lookAt(.36, .842, .44);
    camera.rotateY(1.4 * Math.sin(i * Math.PI / 60));
    camera.updateMatrixWorld(true);
    detail.project(root, camera, { width: 844, height: 390 }, true, false);
    const oldPaint = canvases[0].context.clears;
    rig.update(live({ boostFraction: i / 100 }), gaugeOptions, detail);
    if (!detail.podInView(0)) {
      away = true;
      assert.equal(canvases[0].context.clears, oldPaint);
    } else if (away && !firstReturn) {
      firstReturn = true;
      assert.ok(words(canvases[0]).includes(`${i}%`));
    }
    for (const mesh of hardware) {
      const { index, attributes, drawRange } = mesh.geometry;
      if (mesh.visible && drawRange.count < index.count) trimmed = true;
      // Independent vertex check for every triangle removed by the draw range.
      for (let j = 0; j < index.count; j++) {
        if (mesh.visible && j >= drawRange.start && j < drawRange.start + drawRange.count) continue;
        point.fromBufferAttribute(attributes.position, index.getX(j)).project(camera);
        assert.ok(Math.abs(point.x) > 1 || Math.abs(point.y) > 1 || Math.abs(point.z) > 1);
      }
    }
    if (i === 30) {
      assert.ok(hardware.every(mesh => !mesh.visible));
      rig.update(live(), gaugeOptions); // XR bypass and subsequent return to the cached driver pose
      assert.ok(hardware.every(mesh => mesh.visible && mesh.geometry.drawRange.count === mesh.geometry.index.count));
      rig.update(live(), gaugeOptions, detail);
      assert.ok(hardware.every(mesh => !mesh.visible));
    }
  }
  assert.ok(trimmed && firstReturn);
  assert.deepEqual(hardware.map(mesh => mesh.geometry.attributes.position.version), versions);
});

test("separate pods remain above original vents with stable count and positions and release only owned resources", (t) => {
  const canvases = canvasDocument(t), root = new Group();
  root.rotation.set(.1, .7, -.05); root.position.set(15, 2, -6);
  const ventGeometry = new BufferGeometry(), ventMaterial = new MeshBasicMaterial();
  const vent = new Mesh(ventGeometry, ventMaterial); vent.name = "Mesh119_black1_0"; root.add(vent);
  let sourceDisposals = 0;
  ventGeometry.addEventListener("dispose", () => sourceDisposals++);
  ventMaterial.addEventListener("dispose", () => sourceDisposals++);
  const rig = prepareRacingGauges(root);
  const geometries = new Set(), materials = new Set(), textures = new Set();
  rig.group.traverse(object => {
    assert.equal(object.userData.dynamic, true);
    if (object.geometry) geometries.add(object.geometry);
    if (object.material) materials.add(object.material);
    if (object.material?.map) textures.add(object.material.map);
  });
  rig.update(live(), gaugeOptions);
  const versions = [...textures].map(texture => texture.version);
  assert.deepEqual(rig.faces.map(({ kind }) => kind), ["nos", "hp", "ult", "temp"]);
  rig.faces.forEach(({ kind, face, needle: pointer, canvas, corners }, i) => {
    assert.equal(canvas, canvases[i]);
    assert.equal(face.material.map.image, canvas);
    assert.equal(pointer, needle(rig, kind));
    assert.equal(face.material.fog, false);
    const r = RACING_GAUGE_LAYOUT.radius;
    const expected = [[-r, r], [r, r], [-r, -r], [r, -r]];
    assert.equal(corners.length, expected.length);
    corners.forEach((corner, j) => {
      const local = face.worldToLocal(root.localToWorld(corner.clone()));
      assert.ok(local.distanceTo(new Vector3(...expected[j], 0)) < 1e-8);
    });
  });
  const positions = ["nos", "hp", "ult", "temp"].map(kind => rig.group.getObjectByName(`racing-gauge-${kind}`).position.toArray());
  rig.update(live(), gaugeOptions);
  assert.deepEqual([...textures].map(texture => texture.version), versions, "unchanged values do not upload texture data each frame");
  const initialAngle = needle(rig, "nos").rotation.z;
  rig.update(live({ boostFraction: .501 }), gaugeOptions);
  assert.notEqual(needle(rig, "nos").rotation.z, initialAngle);
  assert.deepEqual([...textures].map(texture => texture.version), versions, "sub-percent needle movement needs no new texture");
  rig.update(live({ boostFraction: .501, boostActive: true }), gaugeOptions);
  assert.deepEqual([...textures].map(texture => texture.version), [versions[0] + 1, ...versions.slice(1)], "only the NOS badge updates");
  rig.update(live(), { ...gaugeOptions, combatAllowed: false });
  assert.deepEqual(["nos", "hp", "ult", "temp"].map(kind => rig.group.getObjectByName(`racing-gauge-${kind}`).position.toArray()), positions);
  assert.equal(rig.group.getObjectByName("racing-gauges-console-fascia"), undefined);
  assert.equal(vent.parent, root); assert.equal(vent.visible, true);
  assert.equal(vent.geometry, ventGeometry); assert.equal(vent.material, ventMaterial);
  const [tl, tr, bl, br] = rig.gaugeCorners;
  assert.ok(tl.x > tr.x && bl.x > br.x, "root +X is screen left from the driver seat");
  assert.ok(tl.y > bl.y && tr.y > br.y);
  assert.ok(bl.y > .84865 && br.y > .84865, "pod faces do not cover the measured original vent top");
  assert.ok(tl.y < .95 && tr.y < .95, "pods stay below the forward windshield view");
  assert.equal(positions[0][1], RACING_GAUGE_LAYOUT.center[1]);
  rig.update(live(), { ...gaugeOptions, visible: false });
  assert.equal(rig.group.visible, false);
  const counts = { geometry: 0, material: 0, texture: 0 };
  for (const geometry of geometries) geometry.addEventListener("dispose", () => counts.geometry++);
  for (const material of materials) material.addEventListener("dispose", () => counts.material++);
  for (const texture of textures) texture.addEventListener("dispose", () => counts.texture++);
  rig.dispose(); rig.dispose(); rig.update(live(), gaugeOptions);
  assert.equal(root.getObjectByName("racing-gauges"), undefined);
  assert.equal(sourceDisposals, 0);
  assert.deepEqual(counts, { geometry: geometries.size, material: materials.size, texture: textures.size });
  assert.ok(canvases.every(canvas => canvas.width === 1 && canvas.height === 1));
  ventGeometry.dispose(); ventMaterial.dispose();
});

function stockFace() {
  const root = new Group();
  const positions = [];
  for (let i = 0; i < 144; i++) positions.push(-.49 + (i % 12) * .024, .70 + Math.floor(i / 12) * .011, -.482);
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
  const material = new MeshBasicMaterial();
  const mesh = new Mesh(geometry, material);
  mesh.name = "Mesh127__Color_A08_5_0";
  root.add(mesh);
  return { root, mesh, geometry, material };
}
const stockOptions = { units: "mph", brightness: .8, highContrast: false };
const at = (canvas, x, y) => canvas.context.text.find(item => item.localX === x && item.localY === y)?.value;
function instrumentSampler(mesh) {
  const shader = { fragmentShader: ShaderLib.basic.fragmentShader, uniforms: {} };
  mesh.material.onBeforeCompile(shader);
  assert.match(shader.fragmentShader, /texture2D\(map, vMapUv, -0\.65\)/);
  assert.match(shader.fragmentShader, /texture2D\(brzLive, vMapUv\)/);
  assert.match(shader.fragmentShader, /mix\(gl_FragColor.rgb, litReading, reading.a\)/);
  assert.equal(mesh.children.length, 0, "one depth-tested draw on the original face");
  return shader.uniforms.brzLive;
}
function needleSampler(mesh) {
  const shader = { fragmentShader: ShaderLib.basic.fragmentShader, uniforms: {} };
  mesh.material.onBeforeCompile(shader);
  assert.match(shader.fragmentShader, /fwidth\(plate\)/);
  return shader.uniforms.brzNeedles.value;
}

function layeredRig(t) {
  const canvases = canvasDocument(t), fixture = stockFace(), rig = prepareBrzInstruments(fixture.root);
  assert.ok(rig);
  const [plate, lcd] = canvases;
  const staticTexture = fixture.mesh.material.map;
  const sampler = instrumentSampler(fixture.mesh);
  assert.equal(sampler.value.image, lcd);
  assert.equal(staticTexture.image, plate);
  t.after(() => { rig.dispose(); fixture.geometry.dispose(); fixture.material.dispose(); });
  return { canvases, fixture, rig, plate, lcd, staticTexture, sampler };
}

test("seated → close-up → seated replaces only the live GPU storage and keeps the compiled sampler", t => {
  const { rig, fixture, sampler, staticTexture } = layeredRig(t);
  let retired = 0;
  for (const [compact, width] of [[true, 512], [false, 1024], [true, 512]]) {
    const previous = sampler.value;
    const resized = previous.image.width !== width;
    if (resized) previous.addEventListener("dispose", () => retired++);
    rig.update(live(), { ...stockOptions, compact });
    assert.equal(sampler, instrumentSampler(fixture.mesh), "all shader variants see the same uniform");
    assert.equal(sampler.value.image.width, width);
    assert.equal(sampler.value.image.height, width / 2);
    assert.equal(sampler.value !== previous, resized);
    const allocated = sampler.value, version = allocated.version, printed = staticTexture.version;
    rig.update(live({ rpm: 7500 }), { ...stockOptions, compact });
    assert.equal(sampler.value, allocated);
    assert.equal(allocated.version, version, "pointer motion never uploads an LCD");
    assert.equal(staticTexture.version, printed);
  }
  assert.equal(retired, 2);
});

test("optical close-up paints a 2K plate once and holds it across repeated focus and RPM sweeps", t => {
  const { rig, fixture, plate, sampler, staticTexture } = layeredRig(t);
  rig.update(live(), stockOptions);
  const lcdVersion = sampler.value.version;
  let retires = 0;
  staticTexture.addEventListener("dispose", () => retires++);
  rig.face.projectWidth(1024);
  rig.update(live(), stockOptions);
  assert.equal(retires, 1);
  assert.deepEqual([plate.width, plate.height], [2048, 1024]);
  const upgraded = fixture.mesh.material.map, version = upgraded.version;
  assert.notEqual(upgraded, staticTexture);
  assert.equal(upgraded.image, plate);
  assert.equal(upgraded.anisotropy, staticTexture.anisotropy);
  assert.equal(rig.face.canvas.width, 2048);
  for (let i = 0; i < 60; i++) {
    rig.face.projectWidth(i % 2 ? 256 : 1024);
    rig.update(live({ rpm: 1200 + i * 100 }), stockOptions);
  }
  assert.equal(fixture.mesh.material.map, upgraded);
  assert.equal(upgraded.version, version);
  assert.equal(sampler.value.version, lcdVersion);
  upgraded.addEventListener("dispose", () => retires++);
  rig.dispose();
  assert.equal(retires, 2);
});

// Sparse, conservative calibration bounds of the actual source face, in the
// 1024x512 texture frame. These measurements do not embed licensed mesh data.
// The lower center ends at y≈465 while the two side lobes continue below it.
const faceShoulder = [[0, 512], [16, 363], [32, 304], [64, 219], [96, 149],
  [128, 89], [160, 51], [224, 13], [288, 1], [384, 5], [448, 21], [464, 26]];
function onMeasuredFace(x, y) {
  if (y > 464) return y <= 500 && ((x >= 80 && x <= 240) || (x >= 800 && x <= 944));
  if (y < 0) return false;
  const index = faceShoulder.findIndex(([row]) => row >= y);
  if (index < 0) return false;
  const [y0, x0] = faceShoulder[Math.max(0, index - 1)], [y1, x1] = faceShoulder[index];
  const edge = y0 === y1 ? x1 : x0 + (x1 - x0) * (y - y0) / (y1 - y0);
  return x >= edge && x <= 1024 - edge;
}

test("both FR-S speed scales and warning lamps fit the source face without tach overlap", t => {
const { rig, plate, lcd } = layeredRig(t);
  rig.update(live({ clusterMask: 8191, vehicleMask: 1 << 4, absEnabled: false, tcsEnabled: false }), { ...stockOptions, compact: true });
  assert.equal(plate.width, 1024);
  assert.equal(lcd.width, 512);
  const ticks = plate.context.strokes.filter(x => x.color === "#f1f5f9");
  assert.equal(ticks.length, 86, "both MPH and km/h scales retain all their ticks");
  for (const stroke of plate.context.strokes) for (const [x, y] of stroke.path)
    assert.ok(onMeasuredFace(x, y), `printed scale must fit at ${x},${y}`);
  for (const label of ["MPH", "km/h", "RPM×1000"])
    assert.ok(words(plate).includes(label), label);
  for (const label of ["CRUISE", "TIRES", "EPS", "BRAKE", "TRAC OFF", "ABS OFF", "◀", "▶"])
    assert.ok(words(lcd).includes(label), label);
  rig.update(live({ signal: "stale", instrumentPower: "running" }), stockOptions);
  assert.equal(at(lcd, 150, 127), "—");
});
test("stock FR-S instruments show confirmed Park and actual speed/gear without rewriting the source mesh", t => {
const { rig, lcd, fixture } = layeredRig(t);
  assert.notEqual(fixture.mesh.geometry, fixture.geometry);
  assert.equal(fixture.geometry.getAttribute("uv"), undefined);
  rig.update(live({ cockpitMask: 64 | (8 << 7), gear: 0 }), stockOptions);
  assert.equal(at(lcd, 92, 160), "60");
  assert.equal(at(lcd, 150, 127), "P");
  assert.equal(at(lcd, 84, 172), undefined);
  rig.update(live({ cockpitMask: 8 << 7, gear: 0 }), stockOptions);
  assert.equal(at(lcd, 150, 127), "N");
  assert.equal(at(lcd, 84, 172), undefined);
  rig.update(live({ gear: -1 }), { ...stockOptions, units: "kmh" });
  assert.equal(at(lcd, 92, 160), "97");
  assert.equal(at(lcd, 150, 127), "R");
});
test("speed and selected gear sit above the driver’s wheel through the RPM sweep", t => {
const { rig, lcd, fixture } = layeredRig(t);
  const vectors = needleSampler(fixture.mesh);
  for (const rpm of [0, 3200, 5500, 9000]) {
    rig.update(live({ speedKph: 195, rpm, gear: 5, cockpitMask: 0 }), stockOptions);
    assert.equal(at(lcd, 92, 160), "121", "digital speed below the hub");
    assert.equal(at(lcd, 150, 127), "5", "gear on the right");
    assert.equal(at(lcd, 84, 172), undefined);
    assert.equal(at(lcd, 100, 82), undefined, "no large central number covers dial");
    const angle = 3 * Math.PI / 4 + rpm / 9000 * (2 * Math.PI - Math.PI / 36 - 3 * Math.PI / 4);
    assert.ok(Math.abs(vectors[1].z * 2.03 - Math.cos(angle)) < 1e-8);
    assert.ok(Math.abs(vectors[1].w * 2.03 - Math.sin(angle)) < 1e-8);
  }
});
test("VSC SPORT repaints in green on confirmed assist changes alone in both views", t => {
const { rig, lcd, sampler } = layeredRig(t);
  for (const compact of [false, true]) {
    const options = { ...stockOptions, compact };
    rig.update(live(), options);
    assert.ok(!words(lcd).includes("VSC SPORT"));
    const version = sampler.value.version;
    rig.update(live({ cockpitMask: 192 | 16 }), options);
    assert.equal(sampler.value.version, version + 1);
    assert.equal(lcd.context.text.find(x => x.value === "VSC SPORT")?.color, "#54f58e");
    rig.update(live({ cockpitMask: 192 | 16 }), options);
    assert.equal(sampler.value.version, version + 1);
    rig.update(live(), options);
    assert.ok(!words(lcd).includes("VSC SPORT"));
  }
});
test("20 Hz samples move independent needles without uploading either texture until a reading changes", t => {
  const { rig, fixture, lcd, sampler, staticTexture } = layeredRig(t);
  const [speed] = needleSampler(fixture.mesh);
  t.mock.method(Date, "now", () => 1720000000000);
  const changes = [];
  for (const compact of [true, false]) {
    rig.update(live({ speedKph: 90 }), { ...stockOptions, compact });
    const baseline = sampler.value.version, scales = staticTexture.version;
    let angle = speed.z, moves = 0;
    for (let frame = 0; frame < 300; frame++) {
      const speedKph = 90 + (Math.floor(frame / 3) % 10) / 10;
      rig.update(live({ speedKph }), { ...stockOptions, compact });
      if (speed.z !== angle) { moves++; angle = speed.z; }
      assert.equal(at(lcd, 92, 160), "56");
    }
    assert.equal(staticTexture.version, scales, "unchanged calibration never reuploads printed art");
    assert.equal(sampler.value.version, baseline);
    rig.update(live({ speedKph: 95 }), { ...stockOptions, compact });
    assert.equal(sampler.value.version, baseline + 1);
    assert.equal(at(lcd, 92, 160), "59");
    changes.push(moves);
  }
  assert.ok(changes[0] > 0 && changes[0] < 100, "small seated needles ignore subpixel changes");
  assert.ok(changes[1] > changes[0], "close-up needle retains finer response");
});
test("only visible arrows and warning lamps invalidate the cluster across minute boundaries", t => {
const { rig, lcd, sampler, staticTexture } = layeredRig(t);
  const { BLINKER_LEFT: left, BLINKER_RIGHT: right, HAZARDS: hazards } = VehicleFlags;
  let time = new Date(2026, 5, 2, 11, 58).getTime();
  t.mock.method(Date, "now", () => time);
  const update = patch => rig.update(live(patch), { ...stockOptions, compact: true });
  update({ vehicleMask: hazards });
  const version = sampler.value.version, scales = staticTexture.version;
  update({ vehicleMask: hazards | left });
  assert.equal(sampler.value.version, version);
  assert.ok(words(lcd).includes("◀") && words(lcd).includes("▶"));
  update({ vehicleMask: right });
  assert.ok(!words(lcd).includes("◀") && words(lcd).includes("▶"));
  update({ clusterMask: ClusterFlags.LOW_OIL, absEnabled: false, tcsEnabled: false });
  for (const label of ["OIL", "ABS OFF", "TRAC OFF"]) assert.ok(words(lcd).includes(label));
  assert.ok(!words(lcd).includes("11:58"));
  update({});
  for (const label of ["OIL", "ABS OFF", "TRAC OFF"]) assert.ok(!words(lcd).includes(label));
  time += 60000;
  update({});
  assert.ok(!words(lcd).includes("11:59"));
  assert.equal(staticTexture.version, scales);
});
test("driving distance prioritizes large speed, RPM, gear and units within the measured wells", t => {
const { rig, lcd, plate } = layeredRig(t);
  const options = { ...stockOptions, compact: true };
  rig.update(live({ speedKph: 195, rpm: 7640, gear: 5 }), options);
  assert.equal(plate.width, 1024);
  assert.equal(lcd.width, 512);
  assert.equal(at(lcd, 92, 160), "121");
  assert.equal(at(lcd, 150, 127), "5");
  assert.equal(at(lcd, 100, 82), undefined, "original dials remain unobscured");
  assert.ok(plate.context.strokes.some(x => x.color === "#bb2927"));
  rig.update(live({ gear: 0, cockpitMask: 64 | (8 << 7) }), { ...options, units: "kmh" });
  assert.equal(at(lcd, 92, 160), "97");
  assert.equal(at(lcd, 150, 127), "P");
  assert.equal(at(lcd, 84, 172), undefined);
});
test("native resolution reuses the face canvas, follows the camera and yields to steering occlusion", () => {
  const root = new Group(), camera = new PerspectiveCamera(60, 2, .01, 10);
  const eye = [.36, .988, -.105], size = { width: 844, height: 390 };
  camera.position.set(...eye); camera.lookAt(.36, .76, .44);
  camera.updateMatrixWorld();
  const parent = { children: new Set(), appendChild(canvas) { this.children.add(canvas); canvas.parentElement = this; } };
  const face = () => ({
    corners: [[.49, .82], [.23, .82], [.49, .70], [.23, .70]].map(([x, y]) => new Vector3(x, y, .44)),
    canvas: { style: {}, setAttribute() {}, remove() { this.parentElement?.children.delete(this); } },
    material: { color: { r: 1 } },
  });
  const dial = face(), pod = face();
  const detail = prepareBrzInstrumentDetail(dial, [pod]);
  const frame = (steer = 0, host = parent, gauges = true) => {
    const compact = detail.project(root, camera, size, true, !!host && gauges);
    detail.show(host, eye, steer, .051);
    return compact;
  };
  assert.equal(frame(), true);
  assert.equal(parent.children.size, 2);
  const style = dial.canvas.style;
  assert.equal(style.display, "block");
  assert.match(style.transform, /^matrix3d/);
  const initial = style.transform;
  dial.material.color.r = .5;
  camera.rotateY(.1); camera.updateMatrixWorld();
  frame();
  assert.notEqual(style.transform, initial);
  assert.match(style.filter, /^brightness/);
  frame(.5);
  assert.equal(style.display, "none");
  assert.equal(pod.canvas.style.display, "block");
  frame(0, parent, false);
  assert.equal(pod.canvas.style.display, "none");
  assert.equal(style.display, "block");
  frame(0, null);
  assert.equal(style.display, "none");
  size.width = 3000; size.height = 1500;
  assert.equal(frame(), false);
  camera.rotateY(Math.PI); camera.updateMatrixWorld();
  frame();
  assert.equal(style.display, "none");
  assert.equal(pod.canvas.style.display, "none");
  detail.dispose();
  assert.equal(parent.children.size, 0);
});

test("FR-S hardware is painted once while moving needles and the two LCDs stay independent", t => {
  const { rig, plate, lcd, staticTexture, sampler } = layeredRig(t);
  const options = { ...stockOptions, speedScale: "single", compact: true };
  rig.update(live({ rpm: 0 }), options);
  const finish = plate.context.gradients.length, printed = staticTexture.version;
  assert.ok(plate.context.gradients.filter(g => g.kind === "radial").length >= 3);
  assert.ok(plate.context.gradients.every(g => g.stops.length >= 2));
  for (const rpm of [800, 3800, 7500, 9000]) {
    const before = sampler.value.version;
    rig.update(live({ rpm, gear: 4, speedKph: 96.56064 }), options);
    assert.equal(sampler.value.version, before + (rpm === 800 ? 1 : 0), "only gear 3→4 changes the LCD");
    assert.equal(at(lcd, 103, 160), "60");
    assert.equal(at(lcd, 150, 127), "4");
    assert.equal(lcd.context.gradients.length, 0, "no material gradients in the telemetry paint");
    assert.equal(plate.context.gradients.length, finish);
    assert.equal(staticTexture.version, printed);
  }
});

test("all four pod finishes are reused when their readings change", t => {
  const canvases = canvasDocument(t), rig = prepareRacingGauges(new Group());
  t.after(() => rig.dispose());
  rig.update(live(), gaugeOptions);
  const finishes = canvases.map(canvas => canvas.context.gradients.slice());
  rig.update(live({ boostFraction: .93, ultimateFraction: .38 }), { ...gaugeOptions, health: { hp: 90, max: 100 } });
  assert.equal(canvases.length, 4);
  canvases.forEach((canvas, i) => {
    assert.deepEqual(canvas.context.gradients, finishes[i]);
    assert.ok(canvas.context.gradients.some(g => g.kind === "radial"));
    assert.ok(canvas.context.strokes.some(s => s.color === "#f3f7fa" && s.path.length === 10));
    assert.ok(canvas.context.strokes.some(s => s.path.length === 72), "36 fine scale marks supplement the five major marks");
  });
});

test("FR-S UNIT selects one legible analog scale while classic dual artwork stays optional", t => {
  const { rig, plate, lcd, staticTexture, sampler } = layeredRig(t);
  const only = units => ({ ...stockOptions, speedScale: "single", units });
  rig.update(live(), only("mph"));
  const base = staticTexture.version, dynamic = sampler.value.version;
  assert.ok(words(plate).includes("MPH") && !words(plate).includes("km/h"));
  assert.equal(plate.context.strokes.filter(x => x.color === "#f1f5f9").length, 33);
  assert.equal(at(lcd, 103, 160), "60");
  rig.update(live(), only("kmh"));
  assert.equal(staticTexture.version, base + 1, "static face changes once with UNIT");
  assert.equal(sampler.value.version, dynamic + 1, "LCD changes once with UNIT");
  assert.ok(words(plate).includes("KM/H") && !words(plate).includes("MPH"));
  assert.equal(plate.context.strokes.filter(x => x.color === "#f1f5f9").length, 53);
  assert.equal(at(lcd, 103, 160), "97");
  const version = staticTexture.version;
  rig.update(live(), only("kmh"));
  assert.equal(staticTexture.version, version, "no redundant scale upload");
  rig.update(live(), { ...stockOptions, speedScale: "dual" });
  assert.ok(words(plate).includes("MPH") && words(plate).includes("km/h"));
  assert.equal(plate.context.strokes.filter(x => x.color === "#f1f5f9").length, 86);
});
test("metric speed labels leave space between adjacent three-digit readings on the original arc", t => {
  const { rig, plate } = layeredRig(t);
  for (const speedMaxKph of [240, 260, 300]) {
    rig.update(live({ config: { ...live().config, speedMaxKph } }), { ...stockOptions, speedScale: "single", units: "kmh" });
    const labels = plate.context.text.filter(item => item.x < 340 && /^\d+$/.test(item.value));
    assert.deepEqual(labels.map(item => Number(item.value)), Array.from({ length: speedMaxKph / 20 + 1 }, (_, i) => i * 20));
    for (const [i, current] of labels.entries()) {
      assert.match(current.font, /18px/);
      const prev = labels[i - 1];
      if (!prev || Math.abs(current.localY - prev.localY) >= 13) continue;
      const gap = Math.abs(current.localX - prev.localX) - (current.maxWidth + prev.maxWidth) / 2;
      assert.ok(gap >= 1, `leave a gap between ${prev.value} and ${current.value} at ${speedMaxKph} km/h`);
    }
  }
});

test("FR-S redline is clearly marked at 7500 RPM and larger LCDs stay in their recesses", t => {
  const { rig, plate, lcd, staticTexture } = layeredRig(t);
  const config = { ...live().config, maxRpm: 9000, redlineRpm: 7500 };
  rig.update(live({ config, rpm: 7520 }), { ...stockOptions, speedScale: "single" });
  const red = plate.context.strokes.find(x => x.color === "#bb2927");
  assert.ok(red && red.width >= 11);
  const expected = 3 * Math.PI / 4 + 7500 / 9000 * (2 * Math.PI - Math.PI / 36 - 3 * Math.PI / 4);
  assert.ok(Math.abs(red.start - expected) < 1e-8);
  const speed = lcd.context.text.find(x => x.localX === 103 && x.localY === 160);
  const gear = lcd.context.text.find(x => x.localX === 150 && x.localY === 127);
  assert.match(speed?.font ?? "", /33px/);
  assert.match(gear?.font ?? "", /33px/);
  assert.equal(gear.color, speed.color);
  assert.ok(!lcd.context.text.some(x => x.localX === 100 && x.localY === 82));
  const base = staticTexture.version;
  rig.update(live({ config, rpm: 7650 }), { ...stockOptions, speedScale: "single" });
  assert.equal(staticTexture.version, base, "tach movement never rebuilds printed face");
});

test("native FR-S face reuses printed scales, tracks unit, clock and scale changes independently", t => {
const { rig, plate, lcd, staticTexture, sampler, fixture } = layeredRig(t);
  let time = new Date(2026, 5, 2, 11, 58).getTime();
  t.mock.method(Date, "now", () => time);
  rig.update(live(), stockOptions);
  const redline = () => plate.context.strokes.find(x => x.color === "#bb2927")?.start;
  const before = redline(), version = staticTexture.version, liveVersion = sampler.value.version;
  assert.equal(at(lcd, 96, 142), undefined);
  rig.update(live(), { ...stockOptions, brightness: .5 });
  assert.equal(staticTexture.version, version);
  assert.equal(sampler.value.version, liveVersion);
  assert.equal(fixture.mesh.material.color.r, .5);
  time += 60000;
  rig.update(live(), stockOptions);
  assert.equal(sampler.value.version, liveVersion, "the clock beside the hazards owns minute updates");
  rig.update(live(), { ...stockOptions, units: "kmh" });
  assert.equal(at(lcd, 131, 162), "KM/H");
  assert.equal(staticTexture.version, version);
  const config = { ...live().config, speedMaxKph: 200, maxRpm: 7000, redlineRpm: 6000 };
  rig.update(live({ config }), stockOptions);
  assert.equal(staticTexture.version, version + 1);
  assert.notEqual(redline(), before);
  assert.equal(plate.context.strokes.filter(x => x.color === "#f1f5f9").length, 25 + 41);
});
test("stock FR-S instruments suppress stale/unknown needles and restore owned resources", t => {
const canvases = canvasDocument(t), fixture = stockFace(), rig = prepareBrzInstruments(fixture.root);
  rig.update(live(), stockOptions);
  const resources = { geometry: fixture.mesh.geometry, material: fixture.mesh.material,
    texture: fixture.mesh.material.map, liveTexture: instrumentSampler(fixture.mesh).value };
  const disposed = Object.fromEntries(Object.keys(resources).map(x => [x, 0]));
  for (const [k, v] of Object.entries(resources)) v.addEventListener("dispose", () => disposed[k]++);
  rig.update(live(), stockOptions);
  const pointers = () => needleSampler(fixture.mesh).filter(v => v.z || v.w).length;
  assert.equal(pointers(), 4);
  const version = resources.liveTexture.version;
  rig.update(live(), stockOptions);
  assert.equal(resources.liveTexture.version, version);
  for (const patch of [
    { signal: "stale", instrumentPower: "running" },
    { speedKph: null, rpm: null, fuelLiters: null, tempC: null },
    { speedKph: NaN, rpm: Infinity, fuelLiters: NaN, tempC: Infinity },
  ]) {
    rig.update(live(patch), stockOptions);
    assert.equal(pointers(), 0);
    assert.equal(at(canvases[1], 92, 160), "—");
  }
  rig.update(live({ engineOn: false }), stockOptions);
  assert.equal(at(canvases[1], 150, 127), undefined);
  rig.dispose();
  assert.ok(canvases.every(c => c.width === 1 && c.height === 1));
  assert.equal(fixture.mesh.geometry, fixture.geometry);
  assert.equal(fixture.mesh.material, fixture.material);
  assert.equal(fixture.mesh.children.length, 0);
  assert.deepEqual(disposed, { geometry: 1, material: 1, texture: 1, liveTexture: 1 });
  fixture.geometry.dispose(); fixture.material.dispose();
  assert.equal(prepareBrzInstruments(new Group()), undefined);
});
// Shared authored screen fixture for the retained native console regression tests.
function nativeScreen() {
  const root = new Group(), positions = [];
  const quad = (x0, y0, x1, y1) => {
    const z = y => -.4078 - (y - .671834) * .268;
    positions.push(x0,y0,z(y0), x1,y0,z(y0), x0,y1,z(y1), x1,y0,z(y0), x1,y1,z(y1), x0,y1,z(y1));
  };
  quad(-.08, .742, -.006, .748); quad(-.006, .742, .068, .748);
  for (let row = 0; row < 2; row++) for (let col = 0; col < 3; col++)
    quad(-.0815363 + col * .1497881 / 3, .671834 + row * .06688 / 2,
      -.0815363 + (col + 1) * .1497881 / 3, .671834 + (row + 1) * .06688 / 2);
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
  geometry.setAttribute("uv", new Float32BufferAttribute(Array.from({length:96},(_,i)=>i%2?.75:.25), 2));
  const material = new MeshBasicMaterial(), mesh = new Mesh(geometry, material);
  mesh.name = "Mesh116__Color_B05_1_0";
  mesh.position.set(-.00028765, 0, -.03913133); mesh.rotation.y = Math.PI;
  root.add(mesh); root.position.set(6, 7, -12); root.rotation.set(.12, -.6, .08);
  return { root, mesh, geometry, material };
}
const consoleOptions = { tab:"car", brightness:.8, combatAllowed:false };

test("native console textures only the real screen, preserves CD slot and returns matching root-local corners", (t) => {
  const canvases = canvasDocument(t), fixture = nativeScreen();
  const originalPositions = [...fixture.geometry.attributes.position.array], originalUv = [...fixture.geometry.attributes.uv.array];
  const rig = prepareNativeConsole(fixture.root);
  assert.ok(rig);
  t.after(() => { rig.dispose(); fixture.geometry.dispose(); fixture.material.dispose(); });
  assert.equal(fixture.mesh.userData.dynamic, true);
  assert.notEqual(fixture.mesh.geometry, fixture.geometry);
  assert.equal(fixture.mesh.material[0], fixture.material);
  assert.deepEqual(fixture.mesh.geometry.groups, [{start:0,count:12,materialIndex:0},{start:12,count:36,materialIndex:1}]);
  for (let i=0;i<12;i++) {
    assert.equal(fixture.mesh.geometry.attributes.uv.getX(i), .25);
    assert.equal(fixture.mesh.geometry.attributes.uv.getY(i), .75);
  }
  for (let i=12;i<48;i++) {
    const uv = fixture.mesh.geometry.attributes.uv;
    assert.ok(uv.getX(i)>=0 && uv.getX(i)<=1 && uv.getY(i)>=0 && uv.getY(i)<=1);
  }
  const [tl,tr,bl,br] = rig.screenCorners;
  assert.ok(tl.x>tr.x && bl.x>br.x); assert.ok(tl.y>bl.y && tr.y>br.y);
  assert.ok(Math.abs(tl.distanceTo(tr)-.1497881)<1e-6);
  assert.ok(Math.abs(tl.y-.738714)<1e-6 && Math.abs(bl.y-.671834)<1e-6);
  assert.ok(tl.z>.38 && bl.z>.36, "corners include the actual model transform without world/chassis placement");
  assert.deepEqual([...fixture.geometry.attributes.position.array],originalPositions);
  assert.deepEqual([...fixture.geometry.attributes.uv.array],originalUv);
  rig.update(live(), consoleOptions);
  assert.ok(["NOS","HP","ULT","50%","82%","UNAVAILABLE"].every(word=>words(canvases[0]).includes(word)));
  assert.equal(NATIVE_CONSOLE_REGIONS.readout.height,1);
  for (const tab of ["nav","radio","car"]) {
    assert.equal(NATIVE_CONSOLE_REGIONS[tab], undefined);
    assert.ok(!words(canvases[0]).includes(tab.toUpperCase()));
  }
});

test("native console keeps current data/pages stable and restores owned resources without disposing the source", (t) => {
  const canvases=canvasDocument(t), fixture=nativeScreen(), rig=prepareNativeConsole(fixture.root);
  const owned={geometry:fixture.mesh.geometry,material:fixture.mesh.material[1],texture:fixture.mesh.material[1].map};
  const disposed={geometry:0,material:0,texture:0}; let sourceDisposals=0;
  for (const [key,resource] of Object.entries(owned)) resource.addEventListener("dispose",()=>disposed[key]++);
  fixture.geometry.addEventListener("dispose",()=>sourceDisposals++); fixture.material.addEventListener("dispose",()=>sourceDisposals++);
  rig.update(live(),consoleOptions); const version=owned.texture.version;
  rig.update(live(),consoleOptions); assert.equal(owned.texture.version,version);
  rig.update(live(),{...consoleOptions,combatAllowed:true,health:{hp:30,max:200}});
  assert.ok(words(canvases[0]).includes("15%")); assert.ok(words(canvases[0]).includes("70%"));
  rig.update(live({signal:"stale",instrumentPower:"running"}),{...consoleOptions,combatAllowed:true,health:{hp:30,max:200}});
  assert.equal(words(canvases[0]).filter(word=>word==="—").length,3);
  rig.update(live(),{...consoleOptions,tab:"radio",radio:{powered:true,playing:true,title:"Current song",artist:"Current artist",station:"Current station",track:"",muted:false,volume:.6}});
  assert.ok(words(canvases[0]).includes("Current song")); assert.ok(words(canvases[0]).includes("Current artist"));
  assert.ok(words(canvases[0]).includes("PLAYING  ·  VOL 60"));
  rig.update(live(),{...consoleOptions,tab:"nav"}); assert.ok(words(canvases[0]).includes("WAITING FOR GPS"));
  rig.dispose(); rig.dispose();
  assert.deepEqual(disposed,{geometry:1,material:1,texture:1}); assert.equal(sourceDisposals,0);
  assert.equal(fixture.mesh.geometry,fixture.geometry); assert.equal(fixture.mesh.material,fixture.material);
  assert.equal(fixture.mesh.userData.dynamic,undefined);
  assert.equal(canvases[0].width,1); assert.equal(canvases[0].height,1);
  fixture.geometry.dispose(); fixture.material.dispose();
});

function navScene(revision = 1) {
  return {
    revision, available: true, x: 12, z: -8, yaw: 25, title: "Port crossing", metres: 120,
    roads: [{x: 0, z: 5, hx: 20, hz: 3, horizontal: true}, {x: 3, z: 1, hx: 1, hz: 18, horizontal: false}],
    blocks: [{x: 14, z: 4, hx: 2, hz: 4}],
    lanes: [{start: {x: 0, z: 1}, end: {x: 8, z: 2}, mode: "road"}],
    route: [{x: 11, z: -8}, {x: 17, z: 15}], destination: {x: 17, z: 15}, objective: {x: 18, z: 11},
  };
}

test("FR-S NAV zoom repaints only its own viewport and retains the legal route", t => {
  const canvases = canvasDocument(t), fixture = nativeScreen(), rig = prepareNativeConsole(fixture.root);
  t.after(() => { rig.dispose(); fixture.geometry.dispose(); fixture.material.dispose(); });
  const map = navScene(), texture = fixture.mesh.material[1].map;
  const options = { ...consoleOptions, tab: "nav", navigation: map, mapRange: 480 };
  const route = () => canvases[0].context.strokes.find(stroke => stroke.color === "#78e4ff")?.path;
  rig.update(live(), options);
  const base = texture.version, baseline = route();
  assert.ok(baseline?.length, "render a real route from the same map");
  assert.ok(words(canvases[0]).includes("480 M"));
  rig.update(live(), { ...options, mapRange: 240 });
  assert.equal(texture.version, base + 1, "closer zoom repaints exactly once");
  assert.ok(words(canvases[0]).includes("240 M"));
  assert.notDeepEqual(route(), baseline, "route canvas coordinates scale with map zoom");
  rig.update(live(), { ...options, mapRange: 240 });
  assert.equal(texture.version, base + 1, "unchanged zoom reuses the texture");
  rig.update(live(), { ...options, mapRange: 960 });
  assert.equal(texture.version, base + 2, "overview zoom repaints only on change");
  assert.ok(words(canvases[0]).includes("960 M"));
});

test("FR-S NAV keeps the route and station banner on one screen with cached redraws", t => {
  const canvases = canvasDocument(t), fixture = nativeScreen(), rig = prepareNativeConsole(fixture.root);
  t.after(() => { rig.dispose(); fixture.geometry.dispose(); fixture.material.dispose(); });
  const map = navScene(), texture = fixture.mesh.material[1].map;
  const opts = { ...consoleOptions, tab: "nav", navigation: map };
  rig.update(live(), opts);
  const first = texture.version;
  assert.ok(words(canvases[0]).includes("PORT CROSSING"), "real route title still visible");
  assert.ok(canvases[0].context.strokes.some(stroke => stroke.color === "#78e4ff"), "real route remains");
  rig.update(live(), { ...opts, stationNotice: "Moonlight" });
  assert.equal(texture.version, first + 1, "station change adds one map repaint");
  assert.ok(words(canvases[0]).includes("MOONLIGHT"));
  assert.ok(words(canvases[0]).includes("PORT CROSSING"));
  rig.update(live(), { ...opts, stationNotice: "Moonlight", radio: { station: "other" } });
  assert.equal(texture.version, first + 1, "other radio metadata does not repaint NAV");
  rig.update(live(), opts);
  assert.equal(texture.version, first + 2, "banner expiration repaints once");
  assert.ok(!words(canvases[0]).includes("MOONLIGHT"));
  assert.ok(words(canvases[0]).includes("PORT CROSSING"));
});

test("the physical NAV reuses the authored live and waiting canvases across a GPS gap and graph rebuild", t => {
  const canvases = canvasDocument(t), fixture = nativeScreen();
  const device = {enabled: true, release: new Set()};
  const rig = prepareNativeConsole(fixture.root, () => device), material = fixture.mesh.material[1];
  const show = (view, units = "mph") => rig.update(live(), {...consoleOptions, tab: "nav", units, navigation: view});
  show(navScene());
  const chart = material.map, chartVersion = chart.version, chartPaints = chart.image.context.clears;
  assert.equal(canvases.length, 1);
  show();
  const waiting = material.map, waitingVersion = waiting.version, waitingPaints = waiting.image.context.clears;
  assert.notEqual(waiting, chart);
  assert.equal(canvases.length, 2);
  assert.ok(words(rig.face.canvas).includes("WAITING FOR GPS"));
  for (const broken of [{available: false}, {available: true, x: null, z: 4}, {available: true, z: 7},
    {available: true, x: 1, z: NaN}]) {
    show(broken, "kmh");
    assert.equal(material.map, waiting);
    assert.equal(rig.face.canvas, waiting.image);
    assert.equal(waiting.version, waitingVersion);
  }
  show(navScene(200));
  assert.equal(material.map, chart);
  assert.equal(rig.face.canvas, chart.image);
  assert.equal(chart.version, chartVersion);
  assert.equal(chart.image.context.clears, chartPaints);
  assert.ok(words(rig.face.canvas).includes("PORT CROSSING"));
  show(undefined, "kmh");
  assert.equal(material.map, waiting);
  assert.equal(waiting.image.context.clears, waitingPaints);
  assert.equal(canvases.length, 2);
  rig.dispose();
});

test("each changed NAV drawing input repaints a retained view, including changed graph contents and units", t => {
  canvasDocument(t);
  const fixture = nativeScreen(), device = {enabled: true, release: new Set()};
  const rig = prepareNativeConsole(fixture.root, () => device), material = fixture.mesh.material[1];
  const show = (view, units = "mph") => rig.update(live(), {...consoleOptions, tab: "nav", units, navigation: view});
  for (const change of [
    n => n.x++, n => n.z++, n => n.yaw++, n => n.title = "New mission", n => n.metres++,
    n => n.destination.x++, n => n.objective.z++, n => n.route[1].x++, n => n.route = null,
    n => n.roads[0].hx++, n => n.roads.reverse(), n => n.blocks[0].hz++, n => n.blocks.push({...n.blocks[0]}),
    n => n.lanes[0].mode = "trolley", n => n.lanes[0].start.x++, n => n.lanes[0].end.z++,
  ]) {
    show(navScene());
    const map = material.map, version = map.version;
    show(undefined);
    const changed = navScene(4); change(changed); show(changed);
    assert.equal(material.map, map);
    assert.equal(map.version, version + 1, change.toString());
  }
  show(navScene());
  const map = material.map, version = map.version;
  show(undefined); show(navScene(4), "kmh");
  assert.equal(material.map, map); assert.equal(map.version, version + 1);
  assert.ok(words(map.image).includes("120 M"));
  const reused = navScene(60);
  show(reused);
  const resident = material.map, before = resident.version;
  reused.title = "Changed on the existing sample"; reused.revision++;
  show(reused);
  assert.equal(resident.version, before + 1, "a revised in-place sample invalidates its previously painted key");
  assert.ok(words(resident.image).includes("CHANGED ON THE EXISTING SAMPLE"));
  show(undefined);
  reused.title = "Revised outside the active page"; reused.revision++;
  show({...reused});
  assert.equal(resident.version, before + 2, "an older source may change while the waiting image is active");
  assert.ok(words(resident.image).includes("REVISED OUTSIDE THE ACTIVE PAGE"));
  rig.dispose();
});

test("resubmitted GPS and mission markers are compared with their previously painted coordinates", t => {
  canvasDocument(t);
  const fixture = nativeScreen(), device = {enabled: true, release: new Set()};
  const rig = prepareNativeConsole(fixture.root, () => device), sampler = createNativeConsoleNavigation();
  const map = {map_id: "city", collider_chunks: []}, pose = {x: 0, y: 0, z: 0, yaw: 0};
  const destination = {x: 11, z: 12}, mission = {title: "Pickup", objective: "Drive", target: {x: 6, z: 7}};
  const sample = () => sampler.sample(map, pose, destination, mission);
  const show = navigation => rig.update(live(), {...consoleOptions, tab: "nav", navigation});
  const first = sample();
  assert.equal(first.route, null);
  show(first);
  const resident = rig.face.material.map;
  for (const marker of [destination, mission.target]) {
    const version = resident.version;
    show(undefined);
    marker.x += 10;
    const next = sample();
    assert.equal(next.route, null);
    assert.equal(next.destination, destination);
    assert.equal(next.objective, mission.target);
    show(next);
    assert.equal(rig.face.material.map, resident);
    assert.equal(resident.version, version + 1);
  }
  rig.dispose();
});

test("radio and car writes invalidate the retained live NAV page and loss releases only the inactive face", t => {
  const canvases = canvasDocument(t), fixture = nativeScreen(), device = {enabled: true, release: new Set()};
  const rig = prepareNativeConsole(fixture.root, () => device), material = fixture.mesh.material[1];
  const nav = view => rig.update(live(), {...consoleOptions, tab: "nav", navigation: view});
  nav(navScene()); const chart = material.map;
  nav(); const waiting = material.map;
  for (const tab of ["radio", "car"]) {
    rig.update(live(), {...consoleOptions, tab});
    assert.equal(material.map, chart);
    assert.equal(rig.face.canvas, chart.image);
    assert.ok(words(rig.face.canvas).includes(tab === "radio" ? "RADIO OFF" : "CONDITION"));
    const pageVersion = chart.version;
    nav(); assert.equal(material.map, waiting);
    nav(navScene(11)); assert.equal(material.map, chart); assert.equal(chart.version, pageVersion + 1);
    assert.ok(words(chart.image).includes("PORT CROSSING"));
  }
  nav();
  const released = [0, 0];
  chart.addEventListener("dispose", () => released[0]++);
  waiting.addEventListener("dispose", () => released[1]++);
  device.enabled = false;
  for (const release of device.release) release();
  assert.deepEqual(released, [1, 0]);
  assert.equal(rig.face.canvas, waiting.image);
  assert.equal(waiting.image.width, 1024);
  nav(navScene(50));
  assert.equal(material.map, waiting);
  assert.equal(canvases.length, 2);
  assert.ok(words(rig.face.canvas).includes("PORT CROSSING"));
  rig.dispose(); rig.dispose();
  assert.deepEqual(released, [1, 1]);
  assert.ok(canvases.every(c => c.width === 1 && c.height === 1));
  assert.equal(fixture.mesh.material, fixture.material);
});

test("native glass swaps the active texture canvas in place and preserves its current CSS and draw order", async t => {
  const { JSDOM } = await import("jsdom");
  const dom = new JSDOM("<main></main>");
  t.after(() => dom.window.close());
  const doc = dom.window.document, parent = doc.querySelector("main");
  const root = new Group(), camera = new PerspectiveCamera(60, 2, .01, 10);
  const eye = [.36, .988, -.105], size = { width: 844, height: 390 };
  camera.position.set(...eye); camera.lookAt(.36, .76, .44); camera.updateMatrixWorld();
  const dial = {
    corners: [[.49, .82], [.23, .82], [.49, .70], [.23, .70]].map(([x, y]) => new Vector3(x, y, .44)),
    canvas: doc.createElement("canvas"), material: { color: { r: .5 } },
  };
  const first = dial.canvas, pod = { ...dial, canvas: doc.createElement("canvas") };
  const detail = prepareBrzInstrumentDetail(dial, [pod]);
  detail.project(root, camera, size, true, true);
  detail.show(parent, eye, 0, .051);
  const css = first.style.cssText;
  assert.match(css, /matrix3d/); assert.match(css, /brightness/);
  dial.canvas = doc.createElement("canvas");
  detail.show(parent, eye, 0, .051);
  assert.deepEqual([...parent.children], [dial.canvas, pod.canvas]);
  assert.equal(dial.canvas.style.cssText, css);
  assert.equal(dial.canvas.getAttribute("aria-hidden"), "true");
  detail.show(parent, eye, .5, .051);
  dial.canvas = first;
  detail.show(parent, eye, 0, .051);
  assert.deepEqual([...parent.children], [first, pod.canvas]);
  assert.equal(first.style.display, "block");
  detail.dispose();
  assert.equal(parent.childElementCount, 0);
});

test("native NAV ignores unrelated car and radio changes while illumination and its own revision stay current", (t) => {
  canvasDocument(t);
  const fixture=nativeScreen(),rig=prepareNativeConsole(fixture.root),material=fixture.mesh.material[1],texture=material.map;
  t.after(()=>{rig.dispose();fixture.geometry.dispose();fixture.material.dispose();});
  const navigation={revision:1,available:false},options={...consoleOptions,tab:"nav",units:"mph",navigation};
  rig.update(live(),options);const version=texture.version,lit=material.color.r;
  for(let sample=1;sample<=20;sample++)rig.update(live({tempC:97+sample*.1,boostFraction:.5+sample*.01}),
    {...options,health:{hp:sample,max:100},radio:{powered:true,title:`Track ${sample}`,credits:{id:sample}}});
  assert.equal(texture.version,version,"twenty unrelated telemetry updates must upload no NAV pixels");
  rig.update(live({engineOn:false}),options);
  assert.ok(material.color.r<lit,"power remains current without repainting unchanged NAV content");
  assert.equal(texture.version,version);
  rig.update(live(),{...options,brightness:.4});
  assert.equal(texture.version,version,"brightness changes material illumination only");
  rig.update(live(),{...options,navigation:{...navigation,revision:2}});
  assert.equal(texture.version,version+1,"the shared map sample owns NAV refresh");
  rig.update(live(),{...options,units:"kmh",navigation:{...navigation,revision:2}});
  assert.equal(texture.version,version+2);
});

test("compact RADIO dedicates the screen to the track, station and playback state", t => {
  const fixture = nativeScreen(), canvases = canvasDocument(t), rig = prepareNativeConsole(fixture.root);
  const texture = rig.face.material.map;
  t.after(() => { rig.dispose(); fixture.geometry.dispose(); fixture.material.dispose(); });
  const radio = {powered:true,playing:true,title:"After Hours",artist:"Artist",station:"Moonlight",track:"",muted:false,volume:.65};
  const options = {...consoleOptions,tab:"radio",compactRadio:true,radio};
  rig.update(live(),options);
  assert.deepEqual(words(canvases[0]),["Moonlight","65","After Hours"]);
  assert.match(canvases[0].context.text.at(-1).font,/148px/);
  const version = texture.version;
  rig.update(live(),{...options,rating:1,radio:{...radio,artist:"Other"}});
  assert.equal(texture.version,version,"invisible ratings and artist changes need no upload");
  rig.update(live(),{...options,radio:{...radio,playing:false}});
  assert.equal(texture.version,version+1,"the pause symbol changes even when volume stays the same");
  rig.update(live(),{...options,radio:{...radio,muted:true,title:"An especially long song title for the narrow screen"}});
  assert.ok(words(canvases[0]).includes("MUTE"));
  assert.match(words(canvases[0]).at(-1),/…$/);
  rig.update(live(),{...options,radio:{...radio,powered:false}});
  assert.deepEqual(words(canvases[0]),["RADIO OFF"]);
  rig.update(live(),{...options,compactRadio:false});
  assert.ok(words(canvases[0]).includes("Artist") && !words(canvases[0]).includes("CAR"));
});

test("native RADIO keys only its displayed state and never serializes unrelated store metadata", (t) => {
  const canvases=canvasDocument(t),fixture=nativeScreen(),rig=prepareNativeConsole(fixture.root),texture=fixture.mesh.material[1].map;
  t.after(()=>{rig.dispose();fixture.geometry.dispose();fixture.material.dispose();});
  const radio={powered:true,playing:true,title:"Song",artist:"Artist",station:"Station",track:"source-a",muted:false,volume:.6};
  const options={...consoleOptions,tab:"radio",radio};
  rig.update(live(),options);const version=texture.version;
  const unrelated={...radio,track:"source-b",volume:.604};
  Object.defineProperty(unrelated,"credits",{enumerable:true,get(){throw Error("Unrelated radio metadata must not be read");}});
  rig.update(live({tempC:103,boostFraction:.3}),{...options,radio:unrelated,navigation:{revision:20}});
  assert.equal(texture.version,version,"hidden source ID and sub-percent volume changes do not alter these pixels");
  rig.update(live(),{...options,radio:{...radio,volume:.61}});
  assert.equal(texture.version,version+1);assert.ok(words(canvases[0]).includes("PLAYING  ·  VOL 61"));
  rig.update(live(),{...options,radio:{...radio,muted:true}});
  assert.equal(texture.version,version+2);
  rig.update(live(),{...options,radio:{...radio,muted:true,volume:.2}});
  assert.equal(texture.version,version+2,"muted volume is not visible");
  rig.update(live(),{...options,radio:{...radio,powered:false}});
  assert.equal(texture.version,version+3);
  rig.update(live(),{...options,radio:{...radio,powered:false,title:"Next song",artist:"Next artist",playing:false}});
  assert.equal(texture.version,version+3,"an off radio keeps its OFF face");
  rig.update(live(),{...options,radio:{...radio,title:"Next song",artist:"Next artist",playing:false}});
  assert.equal(texture.version,version+4);assert.ok(words(canvases[0]).includes("Next song"));
  assert.ok(words(canvases[0]).includes("PAUSED  ·  VOL 60"));
});

test("native CAR invalidates displayed health and threshold polarity and switching tabs never keeps another page's pixels", (t) => {
  const canvases=canvasDocument(t),fixture=nativeScreen(),rig=prepareNativeConsole(fixture.root),texture=fixture.mesh.material[1].map;
  t.after(()=>{rig.dispose();fixture.geometry.dispose();fixture.material.dispose();});
  const options={...consoleOptions,combatAllowed:true,health:{hp:42,max:100}};
  const data=live({tempC:97.1});
  rig.update(data,options);const version=texture.version;
  rig.update(live({tempC:97.4,boostFraction:.5001,ultimateFraction:.7001}),
    {...options,health:{hp:42.1,max:100},navigation:{revision:20},radio:{powered:true,title:"Unrelated"}});
  assert.equal(texture.version,version,"CAR compares displayed percentages and temperature, not hidden precision");
  rig.update(data,{...options,health:{hp:43,max:100}});
  assert.equal(texture.version,version+1);assert.ok(words(canvases[0]).includes("43%"));
  const engine=()=>canvases[0].context.text.find(item=>item.value.startsWith("ENGINE"));
  assert.equal(engine().color,"#aebfc9");
  rig.update({...data,config:{...data.config,overheatC:96}},{...options,health:{hp:43,max:100}});
  assert.equal(texture.version,version+2);assert.equal(engine().color,"#ff987a","changed calibration must repaint the warning even at the same temperature");
  rig.update({...data,config:{...data.config,overheatC:100}},{...options,health:{hp:43,max:100}});
  assert.equal(texture.version,version+3);assert.equal(engine().color,"#aebfc9");
  rig.update(data,{...options,tab:"nav"});assert.ok(words(canvases[0]).includes("WAITING FOR GPS"));
  assert.equal(engine(),undefined);
  rig.update(data,{...options,tab:"radio",radio:{powered:false}});assert.ok(words(canvases[0]).includes("RADIO OFF"));
  assert.equal(words(canvases[0]).includes("WAITING FOR GPS"),false);
  rig.update(data,{...options,combatAllowed:false});assert.ok(words(canvases[0]).includes("82%"));
  assert.ok(words(canvases[0]).includes("UNAVAILABLE"));assert.equal(words(canvases[0]).includes("43%"),false);
  assert.equal(texture.version,version+6,"each deliberate tab switch replaces the complete face once");
});

test("physical NAV uses the installed roads, current pose and cached legal route rather than a decorative map", () => {
  const map={map_id:"city",collider_chunks:[{boxes:[{kind:"road",id:"street",center:[0,0,0],half_extents:[10,.1,100]}]}]};
  const navigation=createNativeConsoleNavigation(), pose={x:0,y:0,z:-50,yaw:0}, destination={x:0,z:50};
  const first=navigation.sample(map,pose,destination,null);
  assert.equal(first.available,true); assert.equal(first.roads.length,1);
  assert.equal(first.metres,100); assert.deepEqual(first.route,[{x:0,z:-50},{x:0,z:50}]);
  assert.equal(navigation.sample(map,{...pose},{...destination},null),first,"render-frame sampling reuses unchanged map/pose work");
  const moved=navigation.sample(map,{...pose,z:-25},destination,null);
  assert.equal(moved.metres,75); assert.equal(moved.revision,first.revision+1);
  const unloaded=navigation.sample(null,pose,destination,null);
  assert.equal(unloaded.available,false); assert.equal(unloaded.route,null);
  // A known directed Harbor network owns routing even if all lanes are closed.
  const closed={...map,map_id:"harbor_gate",authored_layout:{repeat:false,objects:[]}};
  const blocked=navigation.sample(closed,pose,destination,null);
  assert.equal(blocked.route,null); assert.equal(blocked.metres,null);
});

test("both native displays keep mipmaps, sharpen their seated view and enlarge the radio tab and text", t => {
  const canvases = canvasDocument(t), stock = stockFace(), screen = nativeScreen();
  const cluster = prepareBrzInstruments(stock.root), radio = prepareNativeConsole(screen.root);
  t.after(() => {
    cluster.dispose(); radio.dispose();
    for (const item of [stock, screen]) { item.geometry.dispose(); item.material.dispose(); }
  });
  const face = stock.mesh.material, stereo = screen.mesh.material[1];
  assert.notEqual(face.customProgramCacheKey(), stereo.customProgramCacheKey(), "only the instrument shader binds a live sampler");
  for (const material of [face, stereo]) {
    assert.equal(material.fog, false);
    assert.equal(material.map.generateMipmaps, true, "head turns retain filtered text");
    const shader = { fragmentShader: ShaderLib.basic.fragmentShader, uniforms: {} };
    material.onBeforeCompile(shader);
    assert.match(shader.fragmentShader, /texture2D\(map, vMapUv, -0\.65\)/);
  }
  const title = "One very long radio song title ".repeat(5);
  radio.update(live(), { ...consoleOptions, tab: "radio", radio: {
    powered: true, playing: true, muted: false, volume: .65, station: "Highway", artist: "Sample", title,
  }});
  // The FR-S now owns separate static, live and CSS-detail canvases.
  const words = canvases.at(-1).context.text;
  assert.ok(!words.some(entry => entry.value === "RADIO"));
  const visible = words.find(entry => entry.value.endsWith("…"));
  assert.match(visible.font, /100px/);
  assert.ok(visible.value.length < 22 && visible.value.startsWith("One very"));
});

test("a local door alert temporarily replaces the trip on the BRZ LCD and remains legible with ignition off", t => {
const { rig, lcd, fixture, sampler } = layeredRig(t);
  const options = { ...stockOptions, trip: "TRIP 1.23 MI" };
  const value = () => {
    const line = lcd.context.text.find(item => item.localX === 16 && item.localY === 184);
    assert.ok(line && line.maxWidth <= 68, "message stays between the bezels");
    return line.value;
  };
  rig.update(live(), options);
  assert.equal(value(), options.trip);
  for (const [door, alert] of [["open", "DOOR OPEN"], ["locked", "LOCKED"], ["unlocked", "UNLOCKED"], ["moving", "STOP FIRST"]]) {
    rig.update(live({ engineOn: false }), { ...options, door });
    assert.equal(value(), alert);
    assert.equal(at(lcd, 92, 160), undefined);
    assert.equal(fixture.mesh.material.color.r, stockOptions.brightness);
  }
  rig.update(live(), options);
  assert.equal(value(), options.trip);
  const version = sampler.value.version;
  rig.update(live(), options);
  assert.equal(sampler.value.version, version);
});
test("trip records real distance in either unit, ignores stale gaps and teleport steps, then freezes and clears", () => {
  const trip = createBrzTrip();
  const motion = live({ speedKph: 36, positionX: 0, positionZ: 0 });
  trip.sample(motion, 0);
  assert.equal(trip.read("mph"), undefined);
  trip.cycle();
  for (let i = 0; i <= 200; i++) trip.sample({ ...motion, positionZ: i * 5 }, i / 2);
  assert.equal(trip.read("kmh"), "TRIP 1.00 KM");
  assert.equal(trip.read("mph"), "TRIP 0.62 MI");
  trip.sample({ ...motion, positionZ: 5000 }, 100.5);
  trip.sample({ ...motion, signal: "stale" }, 101);
  trip.sample(motion, 101.5);
  trip.sample(motion, 148);
  trip.sample({ ...motion, speedKph: NaN }, 148.5);
  assert.equal(trip.read("kmh"), "TRIP 1.00 KM");
  trip.sample(motion, 149);
  trip.sample({ ...motion, positionZ: -5, gear: -1 }, 149.5);
  trip.sample({ ...motion, positionZ: -10, gear: -1 }, 150);
  trip.cycle();
  for (let i = 0; i < 50; i++) trip.sample(motion, 150 + i / 2);
  assert.equal(trip.read("kmh"), "END 1.01 KM");
  trip.cycle();
  assert.equal(trip.read("kmh"), undefined);
  trip.cycle();
  assert.equal(trip.read("mph"), "TRIP 0.00 MI");
});

test("the three cluster keys reuse device preferences, move on presses only, and release their single draw", t => {
  canvasDocument(t);
  assert.equal(prepareBrzClusterButtons(new Group()), undefined);
  const f = stockFace(), controller = prepareBrzClusterButtons(f.root);
  const prefs = usePreferencesStore.getState();
  t.after(() => { controller.dispose(); f.geometry.dispose(); f.material.dispose(); usePreferencesStore.setState(prefs); });
  const keys = f.root.getObjectByName("driver-cluster-buttons");
  const position = keys.geometry.attributes.position, [unit, trip, dim] = controller.actions;
  assert.equal(keys.visible, false);
  unit.activate();
  assert.equal(usePreferencesStore.getState().speedUnit, prefs.speedUnit);
  const update = (now, reduced = false) => controller.update(live(), now, true, reduced);
  update(1);
  const base = position.getZ(0), version = position.version;
  update(1.05);
  assert.equal(version, position.version);
  unit.activate(); update(1.10);
  assert.ok(position.getZ(0) > base + .001);
  assert.notEqual(usePreferencesStore.getState().speedUnit, prefs.speedUnit);
  assert.equal(typeof unit.activateHeld, "function");
  unit.activateHeld();
  assert.equal(usePreferencesStore.getState().frsAnalogScale,
    prefs.frsAnalogScale === "dual" ? "single" : "dual");
  unit.activateHeld();
  assert.equal(usePreferencesStore.getState().frsAnalogScale, prefs.frsAnalogScale);
  update(1.30);
  assert.equal(position.getZ(0), base);
  unit.activate(); update(1.32, true);
  assert.equal(position.getZ(0), base, "reduced motion retains only the changed button face");
  assert.equal(usePreferencesStore.getState().speedUnit, prefs.speedUnit);
  trip.activate(); update(1.35); assert.match(controller.trip, /^TRIP /);
  trip.activate(); update(1.4); assert.match(controller.trip, /^END /);
  trip.activate(); update(1.45); assert.equal(controller.trip, undefined);
  dim.activate(); assert.equal(usePreferencesStore.getState().dashboardBrightness, .65);
  dim.activate(); assert.equal(usePreferencesStore.getState().dashboardBrightness, .35);
  dim.activate(); assert.equal(usePreferencesStore.getState().dashboardBrightness, 1);
  const canvas = keys.material.map.image;
  controller.dispose(); controller.dispose();
  assert.equal(keys.parent, null);
  assert.equal(canvas.width, 1);
  unit.activate();
  assert.equal(usePreferencesStore.getState().speedUnit, prefs.speedUnit);
});

test("the installed three-key group sits over its original dashboard recesses", {
  skip: !process.env.AVENSKY_BRZ_GLB && "Set AVENSKY_BRZ_GLB to exercise the physical switch alignment.",
}, async t => {
  const { readFile } = await import("node:fs/promises");
  const { loadVehicleGeometry } = await import("../scripts/load-vehicle-geometry.mjs");
  const { Raycaster } = await import("three");
  const { scene } = await loadVehicleGeometry(await readFile(process.env.AVENSKY_BRZ_GLB));
  canvasDocument(t);
  const controller = prepareBrzClusterButtons(scene);
  assert.ok(controller);
  t.after(() => controller.dispose());
  const dashboard = scene.getObjectByName("Mesh119_black1_0");
  const mesh = scene.getObjectByName("driver-cluster-buttons");
  controller.update(live(), 1, true, false);
  scene.updateMatrixWorld(true);
  const eye = new Vector3(.36, .988, -.105);
  for (const action of controller.actions) {
    const ray = new Raycaster(eye, action.point.clone().sub(eye).normalize());
    const [cap] = ray.intersectObject(mesh);
    const [recess] = ray.intersectObject(dashboard);
    assert.ok(cap && recess && recess.distance > cap.distance && recess.distance - cap.distance < .012,
      action.id + " is backed by the dashboard and remains nearer the driver");
    assert.ok(cap.point.distanceTo(action.point) < .0005);
  }
});

test("low fuel, hot and cold pulses only refresh the live layer and respect reduced motion", t => {
  const { rig, lcd, staticTexture, sampler } = layeredRig(t);
  let now = 0;
  t.mock.method(Date, "now", () => now);
  const sample = (tempC, reducedMotion = false) => rig.update(live({fuelLiters: 6.25, tempC}), {...stockOptions, reducedMotion});
  const colors = () => lcd.context.strokes.map(s => s.color);
  sample(105);
  const base = staticTexture.version, start = sampler.value.version;
  assert.ok(colors().includes("#ffbe42") && colors().includes("#ff5036"));
  now = 500; sample(105);
  assert.equal(sampler.value.version, start+1);
  assert.ok(colors().includes("#a63729"));
  sample(43,true);
  assert.ok(colors().includes("#58cbff") && !colors().includes("#ff5036"));
  const steady = sampler.value.version;
  now = 1000; sample(43,true);
  assert.equal(sampler.value.version, steady);
  assert.equal(staticTexture.version, base);
  rig.update(live({fuelLiters:1, tempC:130,signal:"stale",instrumentPower:"running"}),stockOptions);
  assert.ok(!colors().includes("#ffbe42") && !colors().includes("#ff5036"));
});

test("the road layer turns under an upright marker and the song banner expires independently", t => {
  const canvases = canvasDocument(t), fixture = nativeScreen(), rig = prepareNativeConsole(fixture.root);
  t.after(() => { rig.dispose(); fixture.geometry.dispose(); fixture.material.dispose(); });
  const ctx = canvases[0].context;
  const update = (yaw, songNotice) => rig.update(live(), {...consoleOptions,tab:"nav",navigation:{...navScene(yaw),yaw},songNotice});
  update(90, "GAIA · Artist");
  const arrow = () => ctx.strokes.find(x => x.color === "#07121a").path;
  const baseline = arrow();
  assert.equal(ctx.turns.at(-1),-Math.PI/2);
  assert.ok(words(canvases[0]).includes("GAIA · Artist"));
  update(180, "");
  assert.deepEqual(arrow(),baseline);
  assert.equal(ctx.turns.at(-1),0);
  assert.ok(!words(canvases[0]).includes("GAIA · Artist"));
});
