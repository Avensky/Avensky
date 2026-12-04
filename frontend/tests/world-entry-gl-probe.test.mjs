import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { runInNewContext } from "node:vm";
import { BufferGeometry, DataTexture, Float32BufferAttribute, Group, Mesh, PerspectiveCamera, Scene, ShaderMaterial } from "three";

const script = await readFile(new URL("../previews/world-entry-gl-probe.js", import.meta.url), "utf8");

// Execute the shipped observer, not a copy of its implementation. Three's scene
// event is real; the completed renderer and GL calls below are deliberately fake.
// These tests establish the observer contract, not browser/GPU performance.
function fixture(t, onObserve) {
  const tools = new EventTarget(), window = { __THREE_DEVTOOLS__: tools };
  if (onObserve) tools.addEventListener("observe", onObserve);
  const trace = { marks: [{ phase: "alive-before-impact" }], frames: [{ mode: "FIRST_PERSON" }] };
  let clock = 0, disposed = false;
  runInNewContext(script, { window, EventTarget, ArrayBuffer, performance: { now: () => ++clock } },
    { filename: "world-entry-gl-probe.js" });
  const probe = window.auditGL;
  probe.bind(trace);
  const dispose = () => { if (!disposed) { disposed = true; probe.dispose(); } };
  t.after(dispose);
  const calls = [], faults = new Map(), returns = new Map();
  const gl = {};
  for (const name of ["createProgram", "createShader", "shaderSource", "getProgramParameter", "getProgramInfoLog", "getShaderInfoLog", "useProgram",
    "bindBuffer", "bufferData", "bufferSubData", "texSubImage2D", "drawArrays", "finish",
    "getParameter", "getError", "fenceSync", "clientWaitSync", "waitSync", "flush"]) {
    gl[name] = function (...args) {
      calls.push({ name, args, receiver: this });
      if (faults.has(name)) throw faults.get(name);
      return returns.get(name);
    };
  }
  const nativeGL = { ...gl }, properties = new WeakMap(), renderCalls = [], directCalls = [];
  const behavior = { render() {}, direct() {} };
  let target = null;
  const renderer = {
    isWebGLRenderer: true,
    info: { memory: { geometries: 0, textures: 0 }, programs: [] },
    shadowMap: { enabled: false, autoUpdate: true },
    getContext: () => gl, getRenderTarget: () => target,
    properties: { get(material) { if (!properties.has(material)) properties.set(material, {}); return properties.get(material); } },
    render(...args) { renderCalls.push({ args, receiver: this }); return behavior.render(...args); },
    renderBufferDirect(...args) { directCalls.push({ args, receiver: this }); return behavior.direct(...args); },
  };
  const nativeRender = renderer.render, nativeDirect = renderer.renderBufferDirect;
  const scene = new Scene(), group = new Group(), camera = new PerspectiveCamera();
  group.name = "occupied-gameplay-drivers"; scene.add(group);
  const observe = value => tools.dispatchEvent(new CustomEvent("observe", { detail: value }));
  return { window, tools, trace, probe, dispose, gl, nativeGL, renderer, nativeRender, nativeDirect,
    behavior, calls, faults, returns, renderCalls, directCalls, scene, camera, observe,
    setTarget(value) { target = value; }, snapshot: () => JSON.parse(JSON.stringify(probe.snapshot())) };
}

test("devtools observation preserves existing listeners, ignores real scene events, and restores completed renderer methods", t => {
  const seen = [], f = fixture(t, event => seen.push(event.detail));
  const previous = Object.getOwnPropertyDescriptor(globalThis, "__THREE_DEVTOOLS__");
  Object.defineProperty(globalThis, "__THREE_DEVTOOLS__", { value: f.tools, configurable: true });
  try {
    const realScene = new Scene();
    assert.equal(seen.at(-1), realScene, "the installed Three Scene constructor dispatches its actual event");
    assert.equal(f.snapshot().observedRenderers.length, 0, "a Scene is not a renderer");
    f.observe({ isWebGLRenderer: true, render() {} });
    assert.equal(f.snapshot().observedRenderers.length, 0, "incomplete renderer-shaped objects are ignored");
    f.observe(f.renderer);
    assert.equal(f.window.__THREE_DEVTOOLS__, f.tools);
    assert.equal(seen.at(-1), f.renderer, "existing devtools listeners still receive the renderer");
    assert.equal(f.renderCalls.length, 0, "installation does not render or warm the scene");
    assert.equal(f.calls.length, 0, "installation adds no native GL query or synchronization");
    const wrappedRender = f.renderer.render;
    assert.notEqual(wrappedRender, f.nativeRender);
    f.observe(f.renderer);
    assert.equal(f.renderer.render, wrappedRender, "duplicate observe events do not nest wrappers");
    assert.equal(f.snapshot().observedRenderers.length, 1);
    f.dispose();
    assert.equal(f.renderer.render, f.nativeRender);
    assert.equal(f.renderer.renderBufferDirect, f.nativeDirect);
    for (const [name, original] of Object.entries(f.nativeGL)) assert.equal(f.gl[name], original, name + " restored");
    const after = { ...f.renderer };
    f.observe(after);
    assert.equal(seen.at(-1), after, "disposing only removes the probe's own listener");
    assert.equal(after.render, f.nativeRender, "a renderer observed after disposal is untouched");
    assert.equal(f.snapshot().observedRenderers.length, 1);
  } finally {
    if (previous) Object.defineProperty(globalThis, "__THREE_DEVTOOLS__", previous);
    else delete globalThis.__THREE_DEVTOOLS__;
  }
});

test("wrapped native calls preserve arguments, receivers, results and errors without added queries or sync", t => {
  const f = fixture(t), program = {}, buffer = {}, data = new Float32Array(12), renderResult = {};
  f.observe(f.renderer);
  for (const name of ["createProgram", "getProgramParameter", "bufferSubData"]) f.returns.set(name, {});
  // Calls before a captured render use the same pass-through contract.
  assert.equal(f.gl.createProgram(), f.returns.get("createProgram"));
  f.behavior.render = (scene, camera) => {
    assert.equal(scene, f.scene); assert.equal(camera, f.camera);
    assert.equal(f.gl.getProgramParameter(program, 35714), f.returns.get("getProgramParameter"));
    f.gl.bindBuffer(34962, buffer);
    assert.equal(f.gl.bufferSubData(34962, 20, data, 2, 3), f.returns.get("bufferSubData"));
    return renderResult;
  };
  assert.equal(f.renderer.render(f.scene, f.camera), renderResult);
  assert.deepEqual(f.calls.map(call => call.name), ["createProgram", "getProgramParameter", "bindBuffer", "bufferSubData"]);
  assert(f.calls.every(call => call.receiver === f.gl));
  assert.deepEqual(f.calls.at(-1).args, [34962, 20, data, 2, 3]);
  assert.equal(f.renderCalls.at(-1).receiver, f.renderer);
  assert.deepEqual(f.renderCalls.at(-1).args, [f.scene, f.camera]);
  const failure = new Error("native buffer failure");
  f.faults.set("bufferSubData", failure);
  assert.throws(() => f.renderer.render(f.scene, f.camera), error => error === failure);
  f.faults.clear();
  const renderFailure = new Error("native renderer failure");
  f.behavior.render = () => { throw renderFailure; };
  assert.throws(() => f.renderer.render(f.scene, f.camera), error => error === renderFailure);
  const geometry = new BufferGeometry(), material = new ShaderMaterial(), mesh = new Mesh(geometry, material);
  const directFailure = new Error("native draw failure");
  f.behavior.direct = () => { throw directFailure; };
  f.behavior.render = () => f.renderer.renderBufferDirect(f.camera, f.scene, geometry, material, mesh, null);
  assert.throws(() => f.renderer.render(f.scene, f.camera), error => error === directFailure);
  f.returns.set("createProgram", {});
  f.behavior.render = () => { f.gl.createProgram(); return renderResult; };
  assert.equal(f.renderer.render(f.scene, f.camera), renderResult);
  const profile = f.snapshot();
  assert.equal(profile.passes.length, 5);
  assert(profile.passes.every(pass => pass.parent === null && Number.isFinite(pass.endedAt)),
    "errors unwind the pass stack before subsequent frames");
  assert.equal(Object.values(profile.programs).at(-1).draw, undefined, "a failed draw cannot own later native calls");
  assert(!f.calls.some(call => ["finish", "flush", "getParameter", "getError", "fenceSync", "clientWaitSync", "waitSync"].includes(call.name)),
    "the observer never adds native synchronization or state queries");
  geometry.dispose(); material.dispose();
});

test("actual draw cameras, nested targets, buffer ranges, shader textures and the existing finish retain distinct attribution", t => {
  const f = fixture(t), rear = new PerspectiveCamera(), rearTarget = {}, buffer = {}, directResult = {};
  rear.name = 'driver-rear-exterior-camera';
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(new Float32Array(12), 3));
  const data = geometry.attributes.position.array, roof = new DataTexture(new Float32Array(16), 4, 4);
  const material = new ShaderMaterial({ uniforms: { roofHeight: { value: roof } } });
  const mesh = new Mesh(geometry, material); mesh.name = "world-rain"; f.scene.add(mesh);
  const group = { start: 0, count: 3 }, nativePrograms = new Map(), finishes = [];
  f.observe(f.renderer);
  f.trace.marks.push({ phase: "fatal-impact-destruction" }); f.trace.frames.push({ mode: "DEFAULT" });
  f.returns.set("finish", {});
  f.behavior.direct = (camera, scene, suppliedGeometry, suppliedMaterial, object, suppliedGroup) => {
    assert.equal(scene, f.scene); assert.equal(suppliedGeometry, geometry); assert.equal(suppliedMaterial, material);
    assert.equal(object, mesh); assert.equal(suppliedGroup, group);
    const program = {}; f.returns.set("createProgram", program);
    assert.equal(f.gl.createProgram(), program); nativePrograms.set(camera, program);
    f.renderer.properties.get(material).currentProgram = { program, name: "probe", type: "ShaderMaterial" };
    f.gl.useProgram(program); f.gl.bindBuffer(34962, buffer);
    if (camera === rear) f.gl.bufferData(34962, data, 35044, 1, 4);
    else f.gl.bufferSubData(34962, 20, data, 2, 3);
    f.gl.texSubImage2D(3553, 0, 0, 0, 1, 1, 6403, 5126, roof.image.data, 2);
    // Fill the slow-call list with equally timed calls before the log queries.
    // A fast or repeated native call still needs to count in the weather draw.
    for (let i = 0; i < 16; i++) f.gl.useProgram(program);
    if (camera === rear) {
      f.gl.getProgramInfoLog(program);
      f.gl.getShaderInfoLog({});
      f.gl.getShaderInfoLog({});
    }
    f.gl.drawArrays(4, 0, 3);
    return directResult;
  };
  f.behavior.render = (scene, camera) => {
    if (camera === f.camera) {
      f.setTarget(rearTarget);
      try { f.renderer.render(scene, rear); } finally { f.setTarget(null); }
    }
    assert.equal(f.renderer.renderBufferDirect(camera, scene, geometry, material, mesh, group), directResult);
    if (camera === f.camera) finishes.push(f.gl.finish());
  };
  f.renderer.render(f.scene, f.camera);
  const profile = f.snapshot(), [main, nested] = profile.passes;
  assert.equal(main.phase, "fatal-impact-destruction", "the bound original trace remains live");
  assert.equal(main.mode, "DEFAULT"); assert.equal(main.camera, f.camera.uuid); assert.equal(main.target, null);
  assert.equal(nested.parent, main.id); assert.equal(nested.camera, rear.uuid); assert(nested.target);
  assert.equal(nested.cameraName, rear.name);
  assert.equal(main.calls.drawArrays.calls, 1); assert.equal(nested.calls.drawArrays.calls, 1);
  assert.equal(main.calls.bufferSubData.bytes, 12); assert.equal(nested.calls.bufferData.bytes, 16);
  assert.equal(main.calls.texSubImage2D.bytes, 0, "a provided texture view is not labeled exact transferred bytes");
  assert.equal(main.calls.texSubImage2D.sourceViewBytes, roof.image.data.byteLength);
  const update = main.uploads.find(call => call.name === "bufferSubData");
  const allocation = nested.uploads.find(call => call.name === "bufferData");
  assert.equal(update.byteOffset, 20); assert.equal(update.buffer, allocation.buffer);
  const [drawKey, draw] = Object.entries(profile.draws)[0];
  assert.equal(draw.firstTarget, nested.target); assert.equal(draw.firstCamera, rear.uuid);
  assert.equal(draw.object, mesh.uuid); assert.equal(draw.geometry, geometry.uuid); assert.equal(draw.material, material.uuid);
  assert(profile.dataOwners[update.data].includes(drawKey + ":position"));
  const texture = main.uploads.find(call => call.name === "texSubImage2D");
  assert(profile.dataOwners[texture.data].includes(drawKey + ":uniform:roofHeight"));
  const uses = Object.entries(draw.programs);
  assert.equal(uses.length, 2, "offscreen and main native programs retain independent identities");
  assert.deepEqual(uses.map(([, use]) => use.camera), [rear.uuid, f.camera.uuid]);
  assert.deepEqual(uses.map(([, use]) => use.target), [nested.target, null]);
  for (const [id, use] of uses) {
    assert.equal(profile.programs[id].target, use.target);
    assert.equal(use.pass, use.target ? nested.id : main.id);
  }
  const mirrorWeather = nested.weatherDraws[0], canvasWeather = main.weatherDraws[0];
  assert.equal(mirrorWeather.draw, drawKey); assert.equal(mirrorWeather.camera, rear.uuid);
  assert.equal(mirrorWeather.target, nested.target); assert.equal(mirrorWeather.program, uses[0][0]);
  assert.equal(canvasWeather.target, null); assert.equal(canvasWeather.program, uses[1][0]);
  assert.deepEqual(mirrorWeather.calls, { getProgramInfoLog: { calls: 1, ms: 1 }, getShaderInfoLog: { calls: 2, ms: 2 } });
  assert.deepEqual(canvasWeather.calls, {}, "a captured draw with no log calls has an explicit empty receipt");
  assert(!nested.slowCalls.some(call => call.name.endsWith("InfoLog")), "exact weather counts survive slow-list eviction");
  assert.equal(main.slowDraws[0].camera, f.camera.uuid); assert.equal(nested.slowDraws[0].camera, rear.uuid);
  assert(f.directCalls.every(call => call.receiver === f.renderer));
  assert.equal(nativePrograms.size, 2);
  assert.deepEqual(finishes, [f.returns.get("finish")]);
  assert.equal(f.calls.filter(call => call.name === "finish").length, 1);
  assert.equal(main.calls.finish.calls, 1); assert.equal(nested.calls.finish, undefined);
  assert(main.finishedAt >= main.submittedAt && main.endedAt >= main.finishedAt);
  assert.equal(nested.submittedAt, undefined, "the rear pass cannot claim the main frame's finish");
  assert.equal(main.finishedAt - main.submittedAt, main.calls.finish.ms);
  geometry.dispose(); material.dispose(); roof.dispose();
});

test("each named weather or recovery window captures sixteen main frames and their nested renders", t => {
  const f = fixture(t), rear = new PerspectiveCamera(), target = {};
  f.observe(f.renderer);
  f.behavior.render = (scene, camera) => {
    if (camera === rear) return;
    f.setTarget(target);
    try { f.renderer.render(scene, rear); } finally { f.setTarget(null); }
  };
  const phases = ["rain-preparation", "alive-before-impact", "fatal-impact-destruction",
    "defeat-mouse-orbit", "confirmed-recovery-1", "weather-strike",
    "cadence-driving", "cadence-wreck", "cadence-wreck-discard", "cadence-wreck-restored", "cadence-restored", "cadence-alive-exterior"];
  for (const phase of ["world-loading", ...phases, "defeat-touch-orbit", "rain-preparation"]) {
    f.trace.marks.push({ phase });
    for (let frame = 0; frame < 17; frame++) f.renderer.render(f.scene, f.camera);
  }
  const profile = f.snapshot();
  assert.deepEqual(profile.captureWindows, Object.fromEntries(phases.map(phase => [phase, 16])));
  assert.equal(profile.passes.length, phases.length * 16 * 2, "unlisted phases and repeats cannot expand the window");
  for (const phase of phases) {
    const captured = profile.passes.filter(pass => pass.phase === phase);
    const main = captured.filter(pass => pass.main), nested = captured.filter(pass => !pass.main);
    assert.equal(main.length, 16, phase);
    assert.deepEqual(nested.map(pass => pass.parent), main.map(pass => pass.id), phase + " nested mirror ownership");
    assert(nested.every(pass => pass.camera === rear.uuid && pass.target));
  }
});

test("weather receipts preserve each submission up to the bound and count omitted draws", t => {
  const f = fixture(t), mesh = new Mesh(new BufferGeometry(), new ShaderMaterial());
  const ordinary = new Mesh(mesh.geometry, mesh.material), sharedProgram = {};
  mesh.name = "storm-lightning";
  f.observe(f.renderer);
  f.trace.marks.push({ phase: "weather-strike" });
  f.renderer.properties.get(mesh.material).currentProgram = { program: sharedProgram };
  f.behavior.direct = () => f.gl.getProgramInfoLog(sharedProgram);
  f.behavior.render = () => {
    for (let draw = 0; draw < 10; draw++) {
      f.renderer.renderBufferDirect(f.camera, f.scene, mesh.geometry, mesh.material, mesh, null);
      f.renderer.renderBufferDirect(f.camera, f.scene, ordinary.geometry, ordinary.material, ordinary, null);
    }
    f.gl.getProgramInfoLog(sharedProgram);
  };
  f.renderer.render(f.scene, f.camera);
  const profile = f.snapshot(), pass = profile.passes[0];
  assert.equal(profile.maxWeatherDrawsPerPass, 8);
  assert.equal(pass.weatherDraws.length, 8); assert.equal(pass.weatherDrawsDropped, 2);
  assert(pass.weatherDraws.every(draw => profile.draws[draw.draw].name === mesh.name &&
    draw.program && draw.target === null && draw.camera === f.camera.uuid));
  assert.deepEqual(pass.weatherDraws.map(draw => draw.calls.getProgramInfoLog.calls), Array(8).fill(1),
    "ordinary meshes and native calls outside a draw cannot contribute to a weather receipt");
  assert.equal(pass.calls.getProgramInfoLog.calls, 21, "pass totals include even the omitted weather and ordinary calls");
  mesh.geometry.dispose(); mesh.material.dispose();
});

test("covered program initialization follows its native handle to an uncovered weather draw", t => {
  const f = fixture(t), native = {}, mirror = {}, mesh = new Mesh(new BufferGeometry(), new ShaderMaterial());
  let covered = true;
  f.window.document = { querySelector(selector) {
    assert.equal(selector, "[data-world-cover]");
    return covered ? {} : null;
  } };
  f.observe(f.renderer);
  f.returns.set("createProgram", native);
  f.gl.createProgram();
  // Readiness polling can finish later with a different target bound.
  f.setTarget(null); f.gl.getProgramInfoLog(native);
  covered = false; mesh.name = "world-rain";
  f.renderer.properties.get(mesh.material).currentProgram = { program: native };
  f.behavior.direct = () => f.gl.drawArrays(1, 0, 2);
  const rear = new PerspectiveCamera();
  f.behavior.render = (scene, camera) => {
    if (camera === rear) return f.renderer.renderBufferDirect(camera, scene, mesh.geometry, mesh.material, mesh, null);
    f.setTarget(mirror);
    try { f.renderer.render(scene, rear); } finally { f.setTarget(null); }
    f.renderer.renderBufferDirect(camera, scene, mesh.geometry, mesh.material, mesh, null);
  };
  f.renderer.render(f.scene, f.camera);
  const profile = f.snapshot(), draw = profile.passes[1].weatherDraws[0], receipt = profile.programs[draw.program];
  assert(draw.program && receipt.covered && receipt.firstInfoLog.covered && receipt.firstInfoLog.ms >= 0);
  assert.equal(receipt.target, null); assert(draw.target); assert(receipt.firstInfoLog.at < draw.at);
  assert.equal(receipt.draw, undefined); assert.equal(draw.nativeDraws, 1); assert.deepEqual(draw.calls, {});
  const uses = Object.values(profile.draws[draw.draw].weatherFirstUses);
  assert.deepEqual(uses.map(use => use.program), [draw.program, draw.program]);
  assert.deepEqual(uses.map(use => use.camera), [rear.uuid, f.camera.uuid]);
  assert.deepEqual(uses.map(use => use.target), [draw.target, null]);
  assert.deepEqual(f.calls.map(call => call.name), ["createProgram", "getProgramInfoLog", "drawArrays", "drawArrays"]);
  mesh.geometry.dispose(); mesh.material.dispose();
});

test("road counts require native submissions and separate a mirror fallback from loaded streets", t => {
  const f = fixture(t), rear = new PerspectiveCamera(), target = {};
  const geometry = new BufferGeometry(), material = new ShaderMaterial();
  const [road, pending, wire, empty] = ["road-visual-surface", "road-fallback-surface", "road-collision-surface", "road-visual-markings"]
    .map(name => Object.assign(new Mesh(geometry, material), { name }));
  f.observe(f.renderer);
  f.trace.marks.push({ phase: "fatal-impact-destruction" });
  f.behavior.direct = (_camera, _scene, _geometry, _material, mesh) => {
    if (mesh !== empty) f.gl.drawArrays(4, 0, 3);
  };
  f.behavior.render = (scene, camera) => {
    if (camera === f.camera) {
      f.setTarget(target);
      f.renderer.render(scene, rear);
      f.setTarget(null);
    }
    for (const mesh of camera === rear ? [pending, wire] : [road, empty])
      f.renderer.renderBufferDirect(camera, scene, geometry, material, mesh, null);
  };
  f.renderer.render(f.scene, f.camera);
  const [main, mirror] = f.snapshot().passes;
  assert.deepEqual(main.roadDraws, { visual: 1, fallback: 0 });
  assert.deepEqual(mirror.roadDraws, { visual: 0, fallback: 2 });
  geometry.dispose(); material.dispose();
});
