import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import path from "node:path";
import { BufferGeometry, Float32BufferAttribute, Group, Mesh, MeshBasicMaterial, Vector3 } from "three";

// The source uses the bundler's extensionless imports. Resolve only that small
// TypeScript dependency chain with Node's native loader; no Vite/DOM/GPU server.
const sourceResolver = registerHooks({
  resolve(specifier, context, next) {
    return next(specifier.startsWith(".") && !path.extname(specifier) ? `${specifier}.ts` : specifier, context);
  },
});
let prepareRacingGauges, racingGaugeReadings, RACING_GAUGE_FASCIA, prepareBrzInstruments;
try {
  ({ prepareRacingGauges, racingGaugeReadings, RACING_GAUGE_FASCIA } = await import("../src/vehicles/cockpit/racingGauges.ts"));
  ({ prepareBrzInstruments } = await import("../src/vehicles/cockpit/brzInstruments.ts"));
} finally {
  sourceResolver.deregister();
}

function canvasDocument(t) {
  const previous = Object.getOwnPropertyDescriptor(globalThis, "document");
  const canvases = [];
  Object.defineProperty(globalThis, "document", { configurable: true, writable: true, value: {
    createElement(tag) {
      assert.equal(tag, "canvas");
      const context = {
        text: [], strokes: [], fills: [], path: [], arcPath: null,
        clearRect() { this.text = []; this.strokes = []; this.fills = []; },
        fillRect(x, y, width, height) {
          if (x === 0 && y === 0 && width === canvas.width && height === canvas.height) this.clearRect();
        },
        beginPath() { this.path = []; this.arcPath = null; },
        moveTo(x, y) { this.path.push([x, y]); },
        lineTo(x, y) { this.path.push([x, y]); },
        arc(x, y, radius) { this.arcPath = { x, y, radius }; },
        fill() { if (this.arcPath) this.fills.push({ color: this.fillStyle, ...this.arcPath }); },
        stroke() { this.strokes.push({ color: this.strokeStyle, width: this.lineWidth, path: [...this.path] }); },
        fillText(value, x, y) { this.text.push({ value, x, y }); },
      };
      const canvas = { width: 0, height: 0, context, getContext() { return context; } };
      canvases.push(canvas);
      return canvas;
    },
  } });
  t.after(() => {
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
const gaugeOptions = { placement: "console", combatAllowed: true, brightness: .8, visible: true };
const words = (canvas) => canvas.context.text.map(({ value }) => value);
const needle = (rig, kind) => rig.group.getObjectByName(`racing-gauge-${kind}-needle`);

test("flush racing gauges use separate CAR condition, engine temperature, Special and NOS sources", (t) => {
  const canvases = canvasDocument(t), root = new Group(), rig = prepareRacingGauges(root);
  t.after(() => rig.dispose());
  rig.update(live(), gaugeOptions);
  assert.ok(words(canvases[0]).includes("70%"));
  assert.ok(words(canvases[1]).includes("82%"));
  assert.ok(words(canvases[1]).includes("ENGINE 97°C"));
  assert.ok(words(canvases[2]).includes("50%"));
  assert.ok(["car", "special", "nitrous"].every(kind => needle(rig, kind).visible));
  const carAngle = needle(rig, "car").rotation.z;
  rig.update(live({ tempC: 118, boostFraction: .25, boostActive: true }), gaugeOptions);
  assert.equal(needle(rig, "car").rotation.z, carAngle, "engine temperature cannot move the condition needle");
  assert.ok(words(canvases[1]).includes("ENGINE 118°C"));
  assert.ok(words(canvases[2]).includes("25%"));
  assert.ok(words(canvases[2]).includes("ACTIVE"));
  rig.update(live({ conditionFraction: null, tempC: 101, health: { hp: 100, max_hp: 100 } }), gaugeOptions);
  assert.equal(needle(rig, "car").visible, false, "combat HP cannot fill a missing condition channel");
  assert.ok(words(canvases[1]).includes("—"));
  assert.ok(words(canvases[1]).includes("ENGINE 101°C"));
  rig.update(live(), { ...gaugeOptions, combatAllowed: false });
  assert.equal(rig.group.getObjectByName("racing-gauge-special").visible, false);
  assert.equal(rig.group.getObjectByName("racing-gauge-car").visible, true);
  assert.equal(racingGaugeReadings(live(), false).special, null);
});

test("racing gauges blank unavailable readings and retain only bounded display power during stale telemetry", (t) => {
  const canvases = canvasDocument(t), rig = prepareRacingGauges(new Group());
  t.after(() => rig.dispose());
  rig.update(live(), gaugeOptions);
  const material = rig.group.getObjectByName("racing-gauge-car").children.find(mesh => mesh.material?.map).material;
  const lit = material.color.r;
  rig.update(live({ signal: "stale", instrumentPower: "running" }), gaugeOptions);
  assert.equal(material.color.r, lit);
  assert.ok(["car", "special", "nitrous"].every(kind => !needle(rig, kind).visible));
  assert.ok(canvases.every(canvas => words(canvas).includes("—")));
  rig.update(live({ signal: "stale", instrumentPower: undefined }), gaugeOptions);
  assert.ok(material.color.r < lit, "expiry of confirmed power continuity dims the accessory faces");
  rig.update(live({ engineOn: false }), gaugeOptions);
  assert.ok(canvases.every(canvas => words(canvas).includes("—")));
  rig.update(live({ conditionFraction: NaN, ultimateFraction: null, boostFraction: Infinity, tempC: null }), gaugeOptions);
  assert.ok(["car", "special", "nitrous"].every(kind => !needle(rig, kind).visible));
  assert.ok(words(canvases[1]).includes("ENGINE —°C"));
  rig.update(live({ engineOn: false, cabinMask: (1 << 14) | (2 << 10) }), gaugeOptions);
  assert.equal(needle(rig, "car").visible, true, "confirmed ignition ON powers instruments before the engine runs");
});

test("flush gauges retain one fascia, recenter unarmed readings, and release owned resources once", (t) => {
  const canvases = canvasDocument(t), root = new Group(), rig = prepareRacingGauges(root);
  root.rotation.set(.1, .7, -.05);
  root.position.set(15, 2, -6);
  const geometries = new Set(), materials = new Set(), textures = new Set();
  rig.group.traverse(object => {
    if (object.geometry) geometries.add(object.geometry);
    if (object.material) materials.add(object.material);
    if (object.material?.map) textures.add(object.material.map);
  });
  rig.update(live(), gaugeOptions);
  const versions = [...textures].map(texture => texture.version);
  rig.update(live(), gaugeOptions);
  assert.deepEqual([...textures].map(texture => texture.version), versions, "unchanged readings must not upload canvas textures each frame");
  rig.update(live(), { ...gaugeOptions, combatAllowed: false });
  assert.deepEqual([...textures].map(texture => texture.version), versions);
  const fascia = rig.group.getObjectByName("racing-gauges-console-fascia");
  assert.ok(fascia);
  assert.equal(rig.group.children.length, 1, "all gauges and vent details share one shallow fascia");
  assert.equal(rig.group.getObjectByName("racing-gauges-pillar-housing"), undefined);
  assert.equal(rig.group.getObjectByName("racing-gauges-dash-housing"), undefined);
  assert.deepEqual(fascia.position.toArray(), RACING_GAUGE_FASCIA.center);
  assert.equal(rig.group.getObjectByName("racing-gauge-car").position.x, -.036);
  assert.equal(rig.group.getObjectByName("racing-gauge-nitrous").position.x, .036);
  rig.update(live(), gaugeOptions);
  assert.equal(rig.group.getObjectByName("racing-gauge-special").position.x, -.063);
  assert.equal(rig.group.getObjectByName("racing-gauge-car").position.x, 0);
  assert.equal(rig.group.getObjectByName("racing-gauge-nitrous").position.x, .063);
  root.updateMatrixWorld(true);
  const normal = fascia.getWorldDirection(new Vector3());
  const depth = RACING_GAUGE_FASCIA.depth / 2 + .001;
  for (const kind of ["special", "car", "nitrous"]) {
    const pod = rig.group.getObjectByName(`racing-gauge-${kind}`);
    const direction = pod.getWorldDirection(new Vector3());
    assert.ok(direction.dot(normal) > .999, "all faces stay coplanar with the physical fascia through chassis rotation");
    assert.equal(pod.position.z, depth, "faces remain flush instead of pointing out of separate pods");
  }
  rig.update(live(), { ...gaugeOptions, visible: false });
  assert.equal(rig.group.visible, false);
  const counts = { geometry: 0, material: 0, texture: 0 };
  for (const geometry of geometries) geometry.addEventListener("dispose", () => counts.geometry++);
  for (const material of materials) material.addEventListener("dispose", () => counts.material++);
  for (const texture of textures) texture.addEventListener("dispose", () => counts.texture++);
  rig.dispose();
  rig.dispose();
  rig.update(live(), gaugeOptions);
  assert.equal(root.getObjectByName("racing-gauges"), undefined);
  assert.deepEqual(counts, { geometry: geometries.size, material: materials.size, texture: textures.size });
  assert.ok(canvases.every(canvas => canvas.width === 1 && canvas.height === 1));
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
const at = (canvas, x, y) => canvas.context.text.find(item => item.x === x && item.y === y)?.value;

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

test("stock scales and signal fit the source face without the tach covering speed ticks", (t) => {
  const canvases = canvasDocument(t), fixture = stockFace();
  const instruments = prepareBrzInstruments(fixture.root);
  t.after(() => { instruments.dispose(); fixture.geometry.dispose(); fixture.material.dispose(); });
  instruments.update(live(), stockOptions);
  const context = canvases[0].context;
  for (const stroke of context.strokes) {
    for (const [x, y] of stroke.path)
      assert.ok(onMeasuredFace(x, y), `gauge mark at ${x}, ${y} must fit the curved source face`);
  }
  const tach = context.fills.find(fill => fill.color === "#e5e3dc");
  assert.ok(tach);
  const speedTicks = context.strokes.filter(stroke => stroke.color === "#dededa");
  assert.ok(speedTicks.length > 30);
  for (const tick of speedTicks) for (const [x, y] of tick.path)
    assert.ok(Math.hypot(x - tach.x, y - tach.y) > tach.radius, "later tach fill must not erase speed ticks");
  instruments.update(live({ signal: "stale", instrumentPower: "running" }), stockOptions);
  const signal = context.text.find(item => item.value === "SIGNAL —");
  assert.ok(signal);
  assert.ok(onMeasuredFace(signal.x - 65, signal.y + 10));
  assert.ok(onMeasuredFace(signal.x + 65, signal.y + 10));
});

test("stock FR-S instruments show confirmed Park and actual speed/gear without rewriting the source mesh", (t) => {
  const canvases = canvasDocument(t), fixture = stockFace();
  const instruments = prepareBrzInstruments(fixture.root);
  assert.ok(instruments);
  t.after(() => { instruments.dispose(); fixture.geometry.dispose(); fixture.material.dispose(); });
  assert.notEqual(fixture.mesh.geometry, fixture.geometry);
  assert.equal(fixture.geometry.getAttribute("uv"), undefined);
  instruments.update(live({ cockpitMask: 64 | (8 << 7), gear: 0 }), stockOptions);
  assert.equal(at(canvases[0], 584, 333), "60");
  assert.equal(at(canvases[0], 523, 426), "GEAR  P");
  instruments.update(live({ cockpitMask: 8 << 7, gear: 0 }), stockOptions);
  assert.equal(at(canvases[0], 523, 426), "GEAR  N", "selector 8 is Park only with the automatic bit");
  instruments.update(live({ gear: -1 }), { ...stockOptions, units: "kmh" });
  assert.equal(at(canvases[0], 584, 333), "97");
  assert.equal(at(canvases[0], 523, 426), "GEAR  R");
});

test("stock FR-S instruments suppress stale/unknown needles and restore owned resources", (t) => {
  const canvases = canvasDocument(t), fixture = stockFace();
  const instruments = prepareBrzInstruments(fixture.root);
  const owned = { geometry: fixture.mesh.geometry, material: fixture.mesh.material, texture: fixture.mesh.material.map };
  const disposed = { geometry: 0, material: 0, texture: 0 };
  for (const [name, resource] of Object.entries(owned)) resource.addEventListener("dispose", () => disposed[name]++);
  instruments.update(live(), stockOptions);
  assert.equal(canvases[0].context.strokes.filter(stroke => stroke.color === "#ff873b").length, 4);
  const version = owned.texture.version;
  instruments.update(live(), stockOptions);
  assert.equal(owned.texture.version, version);
  instruments.update(live({ signal: "stale", instrumentPower: "running", cockpitMask: 64 | (8 << 7) }), stockOptions);
  assert.equal(at(canvases[0], 523, 426), "GEAR  —");
  assert.equal(at(canvases[0], 584, 333), "—");
  assert.ok(words(canvases[0]).includes("SIGNAL —"));
  assert.equal(canvases[0].context.strokes.filter(stroke => stroke.color === "#ff873b").length, 0);
  instruments.update(live({ speedKph: null, rpm: null, fuelLiters: null, tempC: null }), stockOptions);
  assert.equal(canvases[0].context.strokes.filter(stroke => stroke.color === "#ff873b").length, 0);
  instruments.update(live({ speedKph: NaN, rpm: Infinity, fuelLiters: NaN, tempC: Infinity }), stockOptions);
  assert.equal(canvases[0].context.strokes.filter(stroke => stroke.color === "#ff873b").length, 0);
  assert.equal(at(canvases[0], 584, 333), "—", "invalid telemetry cannot paint a fictitious zero or NaN speed");
  instruments.update(live({ engineOn: false }), stockOptions);
  assert.equal(at(canvases[0], 523, 426), "GEAR  —");
  instruments.dispose();
  assert.equal(fixture.mesh.geometry, fixture.geometry);
  assert.equal(fixture.mesh.material, fixture.material);
  assert.deepEqual(disposed, { geometry: 1, material: 1, texture: 1 });
  fixture.geometry.dispose();
  fixture.material.dispose();
  assert.equal(prepareBrzInstruments(new Group()), undefined, "unrecognized cabins do not receive the FR-S texture");
});
