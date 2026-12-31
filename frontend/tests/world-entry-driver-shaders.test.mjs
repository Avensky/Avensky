import assert from "node:assert/strict";
import test from "node:test";
import { act, createElement as h, Fragment, useLayoutEffect } from "react";
import { createRoot, extend, useFrame } from "@react-three/fiber";
import { JSDOM } from "jsdom";
import { createServer } from "vite";
import * as THREE from "three";

// Exercise the production controller and entry gate with real Three objects.
// The renderer double models native cache ownership/readiness, not GPU timing.

function rendererDouble(options = {}) {
  const properties = new WeakMap(), programs = [], calls = [], disposals = [];
  const initialTarget = { name: "previous-target" };
  const state = { target: initialTarget, face: 2, mip: 3 };
  let sequence = 0, frame = 0, throwCompile, contextLost = false;
  const context = { isContextLost: () => contextLost };
  if (options.fence) Object.assign(context, {
    SYNC_GPU_COMMANDS_COMPLETE: 37143, ALREADY_SIGNALED: 37146, TIMEOUT_EXPIRED: 37147,
    CONDITION_SATISFIED: 37148, WAIT_FAILED: 37149,
    fenceSync() { const sync = {}; calls.push({ kind: "fence", sync, frame }); return sync; },
    flush() { calls.push({ kind: "flush", frame }); },
    clientWaitSync(sync, flags, timeout) {
      assert.equal(flags, 0); assert.equal(timeout, 0, "optional work cannot wait for the graphics driver");
      calls.push({ kind: "wait", sync, frame }); return options.fence();
    },
    deleteSync(sync) { calls.push({ kind: "deleteFence", sync, frame }); },
  });
  const renderer = {
    isWebGLRenderer: true,
    outputColorSpace: THREE.SRGBColorSpace,
    toneMapping: THREE.ACESFilmicToneMapping,
    toneMappingExposure: 1,
    shadowMap: { enabled: false, type: THREE.PCFShadowMap },
    xr: { enabled: false, isPresenting: false },
    extensions: { has: name => name === "KHR_parallel_shader_compile" && options.parallel !== false },
    properties: { get(material) {
      let value = properties.get(material);
      if (!value) { value = { programs: new Map() }; properties.set(material, value); }
      return value;
    } },
    getContext: () => context,
    getRenderTarget: () => state.target,
    getActiveCubeFace: () => state.face,
    getActiveMipmapLevel: () => state.mip,
    setRenderTarget(target, face = 0, mip = 0) {
      calls.push({ kind: "target", target, face, mip, frame });
      state.target = target; state.face = face; state.mip = mip;
    },
    compile(selection, camera, scene) {
      calls.push({ kind: "compile", selection, camera, scene, frame, target: state.target });
      if (!options.weather) assert.equal(state.target, null, "driver preparation compiles the actual main-canvas output variant");
      if (throwCompile) throw throwCompile;
      const materials = new Set();
      selection.traverse(object => {
        if (!object.isMesh && !object.isLineSegments) return;
        calls.push({ kind: "mesh", object, frame });
        for (const material of Array.isArray(object.material) ? object.material : [object.material]) {
          materials.add(material);
          const stored = renderer.properties.get(material);
          const key = [object.uuid, state.target ? "offscreen" : "canvas", material.side, material.transparent, material.forceSinglePass,
            renderer.outputColorSpace, renderer.toneMapping, material.alphaTest > 0, scene.fog?.constructor.name,
            scene.environment?.uuid ?? ""].join("/");
          let program = stored.programs.get(key);
          if (!program) {
            material.onBeforeCompile({}, renderer);
            let initialized = false;
            program = {
              id: ++sequence, cacheKey: key, target: state.target, camera, ready: Boolean(options.immediatelyReady), material, object, side: material.side,
              polls: 0, diagnostics: undefined,
              isReady() { this.polls++; calls.push({ kind: "poll", program: this, frame }); return this.ready; },
              getUniforms() {
                if (!initialized) {
                  initialized = true; calls.push({ kind: "initialize", program: this, frame });
                }
                return {};
              },
              getAttributes() { this.getUniforms(); return {}; },
              destroy() { disposals.push(this); },
            };
            stored.programs.set(key, program); programs.push(program);
          }
          stored.currentProgram = program;
        }
      });
      return materials;
    },
    render() { throw Error("shader preparation must not issue an extra scene render"); },
  };
  return { renderer, programs, calls, disposals, state, initialTarget,
    frame(value) { frame = value; },
    fail(error) { throwCompile = error; },
    loseContext() { contextLost = true; } };
}

function fixture(createDriverShaderPreparation, options = {}) {
  const probe = rendererDouble(options), controller = createDriverShaderPreparation();
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(), parent = new THREE.Group();
  scene.add(parent);
  const geometry = new THREE.BoxGeometry();
  const material = new THREE.MeshStandardMaterial({ name: "selected-head", side: options.doubleSide ? THREE.DoubleSide : THREE.FrontSide,
    transparent: Boolean(options.doubleSide) });
  const mesh = new THREE.Mesh(geometry, material); mesh.visible = false; parent.add(mesh);
  const resources = [geometry, material];
  resources.forEach(resource => resource.addEventListener("dispose", () => probe.disposals.push(resource)));
  let selected = [mesh], frame = 0;
  const head = { withHeadVisible: render => render(), meshes: () => selected };
  const input = { renderer: probe.renderer, scene, camera, head, owner: {}, frame, enabled: true };
  return { ...probe, controller, input, scene, camera, parent, mesh, material, geometry,
    select(meshes) { selected = meshes; },
    update(nextFrame = ++frame) { frame = nextFrame; input.frame = frame; probe.frame(frame); return controller.update({ ...input }); },
    dispose() { controller.reset(); resources.forEach(resource => resource.dispose()); } };
}
function complete(f, limit = 64) {
  for (let count = 0; count < limit; count++) {
    f.programs.forEach(program => { program.ready = true; });
    if (f.update() === "ready") return;
  }
  assert.fail("a stable selected head must finish preparation in bounded frames");
}
function eventCount(f, kind) { return f.calls.filter(call => call.kind === kind).length; }
function preserveScene(f) {
  const parent = f.mesh.parent, material = f.mesh.material, geometry = f.mesh.geometry;
  const children = [...parent.children], matrix = f.mesh.matrix.toArray(), camera = f.camera.matrixWorld.toArray();
  const renderer = { target: f.state.target, face: f.state.face, mip: f.state.mip,
    output: f.renderer.outputColorSpace, toneMapping: f.renderer.toneMapping,
    xr: f.renderer.xr.enabled, exposure: f.renderer.toneMappingExposure };
  return () => {
    assert.equal(f.mesh.parent, parent); assert.deepEqual(parent.children, children);
    assert.equal(f.mesh.material, material); assert.equal(f.mesh.geometry, geometry); assert.equal(f.mesh.visible, false);
    assert.deepEqual(f.mesh.matrix.toArray(), matrix); assert.deepEqual(f.camera.matrixWorld.toArray(), camera);
    assert.equal(f.state.target, renderer.target); assert.equal(f.state.face, renderer.face); assert.equal(f.state.mip, renderer.mip);
    assert.equal(f.renderer.outputColorSpace, renderer.output); assert.equal(f.renderer.toneMapping, renderer.toneMapping);
    assert.equal(f.renderer.xr.enabled, renderer.xr); assert.equal(f.renderer.toneMappingExposure, renderer.exposure);
    assert.equal(f.disposals.length, 0);
  };
}

test("driver shader preparation waits for exact main-view programs", async t => {
  const vite = await createServer({ server: { middlewareMode: true, hmr: false, ws: false },
    optimizeDeps: { noDiscovery: true, include: [] }, appType: "custom", logLevel: "error" });
  try {
    const { createDriverShaderPreparation, createWeatherShaderPreparation } = await vite.ssrLoadModule("/src/game/modes/tools/prepareDriverShaders.ts");

    await t.test("a ready mirror program cannot complete or restart pending main preparation", () => {
      const f = fixture(createDriverShaderPreparation);
      try {
        const preserved = preserveScene(f);
        assert.equal(f.update(), "pending");
        const main = [...f.programs], compiled = eventCount(f, "compile"), before = f.calls.length;
        assert(main.length > 0);
        assert.equal(f.update(f.input.frame), "pending");
        assert.equal(f.calls.length, before, "the same R3F frame cannot advance preparation twice");
        const mirror = { isReady: () => true, getUniforms: () => ({}), getAttributes: () => ({}) };
        for (let i = 0; i < 3; i++) {
          f.renderer.properties.get(f.material).currentProgram = mirror;
          f.material.needsUpdate = true;
          assert.equal(f.update(), "pending", "only the captured main programs may satisfy readiness");
          preserved();
        }
        assert.equal(eventCount(f, "compile"), compiled, "ordinary mirror version increments do not restart preparation");
        assert(main.every(program => program.polls > 0));
        complete(f);
        assert.deepEqual(f.calls.filter(call => call.kind === "initialize").map(call => call.program), main);
        preserved();
        const compiledView = f.calls.find(call => call.kind === "mesh").object;
        assert.equal(Object.getPrototypeOf(compiledView), f.mesh);
        assert.equal(compiledView.geometry, f.geometry); assert.equal(compiledView.material, f.material);
      } finally { f.dispose(); }
    });

    await t.test("clear weather prepares one rain program even when a rear camera is installed later", () => {
      const f = fixture(createDriverShaderPreparation, { weather: true, immediatelyReady: true });
      const optional = createWeatherShaderPreparation();
      const rain = new THREE.LineSegments(new THREE.BufferGeometry(), new THREE.ShaderMaterial());
      const bolt = new THREE.Mesh(new THREE.PlaneGeometry(), new THREE.ShaderMaterial());
      const mirror = new THREE.Group(), vehicle = new THREE.Group(), target = new THREE.WebGLRenderTarget(16, 8);

      const sensor = new THREE.PerspectiveCamera();
      try {
        rain.name = "world-rain"; bolt.name = "storm-lightning";
        for (const effect of [rain, bolt]) {
          effect.visible = false;
          effect.onBeforeRender = () => assert.fail("compilation must not invoke a weather render callback");
        }
        vehicle.name = "vehicle-presentation-local"; mirror.name = "driver-rear-view-mirror";
        mirror.camera = sensor; mirror.getRenderTarget = () => target;
        f.scene.add(vehicle, rain, bolt);
        const weather = { lightning: false };
        for (let frame = 1; frame <= 5; frame++) {
          f.frame(frame); optional.update({ ...f.input, frame, weather });
        }
        assert.equal(f.programs.length, 1, "a seat without a mirror and reduced motion only needs main rain");
        const canvasRain = f.programs[0];
        assert.equal(canvasRain.material, rain.material); assert.equal(canvasRain.target, null);
        vehicle.add(mirror, sensor); weather.lightning = true;
        for (let frame = 6; frame <= 18; frame++) {
          f.update(frame);
          optional.update({ ...f.input, frame, weather }, !f.controller.initializedOn(frame));
        }
        const mainBolt = f.programs.find(program => program.material === bolt.material);
        assert.equal(f.programs.length, 3, "head, shared rain, canvas bolt");
        assert(!f.calls.some(call => call.kind === "target" && call.target === target),
          "the rear display needs no preparation bind or additional program");
        assert.equal(mainBolt.camera, f.camera); assert.equal(mainBolt.target, null);
        const initializations = f.calls.filter(call => call.kind === "initialize");
        assert.equal(initializations.length, 3);
        assert.equal(new Set(initializations.map(call => call.frame)).size, 3, "the newly enabled bolt yields to the driver");
        assert.equal(f.state.target, f.initialTarget); assert.equal(f.state.face, 2); assert.equal(f.state.mip, 3);
        assert(!rain.visible && !bolt.visible);
      } finally {
        optional.reset(); rain.geometry.dispose(); rain.material.dispose(); bolt.geometry.dispose(); bolt.material.dispose();
        target.dispose(); f.dispose();
      }
    });

    function weatherPair(options) {
      const f = fixture(createDriverShaderPreparation, { weather: true, ...options });
      const optional = createWeatherShaderPreparation();
      const rain = new THREE.LineSegments(new THREE.BufferGeometry(), new THREE.ShaderMaterial());
      const bolt = new THREE.Mesh(new THREE.PlaneGeometry(), new THREE.ShaderMaterial());
      rain.name = "world-rain"; bolt.name = "storm-lightning";
      rain.visible = bolt.visible = false; f.scene.add(rain, bolt);
      return { ...f, rain, bolt,
        updateWeather(frame) {
          f.frame(frame);
          optional.update({ ...f.input, frame, weather: { lightning: true } }, !f.controller.initializedOn(frame));
        },
        dispose() {
          optional.reset(); rain.geometry.dispose(); rain.material.dispose(); bolt.geometry.dispose(); bolt.material.dispose();
          f.dispose();
        } };
    }

    for (const parallel of [true, false]) {
      await t.test(`one spare covered frame prepares both ready weather programs via ${parallel ? "KHR" : "a shared fence"}`, () => {
        const f = weatherPair({ immediatelyReady: true, doubleSide: true, parallel,
          fence: () => f.renderer.getContext().CONDITION_SATISFIED });
        try {
          assert.equal(f.update(1), "pending");
          f.updateWeather(1);
          const weather = f.programs.filter(program => program.material !== f.material);
          assert.equal(weather.length, 2);
          assert(weather.every(program => !program.polls), "the driver gets the entire initialization frame");
          assert.equal(eventCount(f, "wait"), 0);
          assert.equal(eventCount(f, "initialize"), 1);
          const remainingSide = f.programs.find(program => program.material === f.material && !program.polls);
          remainingSide.ready = false;
          assert.equal(f.update(2), "pending");
          f.updateWeather(2);
          const prepared = f.calls.filter(call => call.kind === "initialize" && call.frame === 2);
          assert.deepEqual(new Set(prepared.map(call => call.program.id)), new Set(weather.map(program => program.id)));
          remainingSide.ready = true;
          assert.equal(f.update(3), "ready");
          for (const kind of ["fence", "flush", "wait", "deleteFence"])
            assert.equal(eventCount(f, kind), parallel ? 0 : 1, kind);
        } finally { f.dispose(); }
      });
    }

    await t.test("KHR prepares a ready bolt independently while rain is still linking", () => {
      const f = weatherPair();
      try {
        f.updateWeather(1);
        assert.equal(eventCount(f, "initialize"), 0);
        const rain = f.programs.find(program => program.material === f.rain.material);
        const bolt = f.programs.find(program => program.material === f.bolt.material);
        bolt.ready = true;
        f.updateWeather(2);
        assert.deepEqual(f.calls.filter(call => call.kind === "initialize").map(call => call.program.id), [bolt.id]);
        const polls = bolt.polls;
        rain.ready = true;
        f.updateWeather(3);
        assert.equal(bolt.polls, polls, "completed programs leave the pending set");
        assert.deepEqual(f.calls.filter(call => call.kind === "initialize").map(call => call.program.id), [bolt.id, rain.id]);
      } finally { f.dispose(); }
    });

    await t.test("additional weather variants cannot exceed two initializations per covered frame", () => {
      const f = weatherPair({ immediatelyReady: true });
      try {
        Object.assign(f.bolt.material, { transparent: true, side: THREE.DoubleSide, forceSinglePass: false });
        f.updateWeather(1);
        assert.equal(f.programs.length, 3);
        assert.equal(eventCount(f, "initialize"), 2);
        f.updateWeather(1);
        assert.equal(eventCount(f, "initialize"), 2, "a repeated check cannot spend another frame");
        f.updateWeather(2);
        assert.equal(eventCount(f, "initialize"), 3);
      } finally { f.dispose(); }
    });

    await t.test("optional work abandons unsupported and failed preparations and releases outstanding fences", () => {
      for (const condition of ["unsupported", "compile-error", "timeout", "wait-failed", "signaled"]) {
        const fence = { timeout: 37147, "wait-failed": 37149, signaled: 37148 }[condition];
        const f = fixture(createDriverShaderPreparation, { weather: true, immediatelyReady: true,
          parallel: condition === "compile-error", fence: fence && (() => fence) });
        const optional = createWeatherShaderPreparation();
        const rain = new THREE.LineSegments(new THREE.BufferGeometry(), new THREE.ShaderMaterial());
        rain.name = "world-rain"; rain.visible = false; f.scene.add(rain);
        let compileAttempts = 0;
        rain.material.onBeforeCompile = () => {
          compileAttempts++;
          if (condition === "compile-error") throw Error("unavailable weather variant");
        };
        try {
          for (let frame = 1; frame <= 8; frame++) {
            f.frame(frame);
            optional.update({ ...f.input, frame, weather: { playerId: "local", lightning: false } });
          }
          if (condition === "compile-error") assert.equal(compileAttempts, 1, "a broken owner is not retried every frame");
          if (condition === "unsupported") assert.equal(compileAttempts, 0);
          if (fence) assert(eventCount(f, "wait") > 0, "observe the actual fence status");
          assert.equal(eventCount(f, "initialize"), condition === "signaled" ? 1 : 0);
          optional.reset(); optional.reset();
          if (fence) {
            const created = f.calls.filter(call => call.kind === "fence").map(call => call.sync);
            const released = f.calls.filter(call => call.kind === "deleteFence").map(call => call.sync);
            assert.deepEqual(released, created, "including pending and failed fences, each owned sync is released once");
          }
          assert.equal(f.disposals.length, 0, "Three retains ownership of material programs");
          assert.equal(f.state.target, f.initialTarget);
        } finally { optional.reset(); rain.geometry.dispose(); rain.material.dispose(); f.dispose(); }
      }
    });

    await t.test("both transparent sides finish deferred first use, at most once per frame", () => {
      const f = fixture(createDriverShaderPreparation, { doubleSide: true });
      try {
        const preserved = preserveScene(f);
        assert.equal(f.update(), "pending");
        assert.deepEqual(new Set(f.programs.map(program => program.side)), new Set([THREE.BackSide, THREE.FrontSide]));
        assert.equal(f.material.side, THREE.DoubleSide); preserved();
        const front = f.programs.find(program => program.side === THREE.FrontSide);
        const back = f.programs.find(program => program.side === THREE.BackSide);
        front.ready = true;
        for (let i = 0; i < 3; i++) assert.equal(f.update(), "pending", "front completion cannot stand in for the back side");
        assert.equal(eventCount(f, "initialize"), 1);
        assert.equal(f.calls.find(call => call.kind === "initialize").program, front);
        back.ready = true; complete(f);
        const initialized = f.calls.filter(call => call.kind === "initialize");
        assert.equal(initialized.length, 2);
        assert.equal(new Set(initialized.map(call => call.frame)).size, initialized.length);
        assert.equal(f.material.side, THREE.DoubleSide); preserved();
      } finally { f.dispose(); }
    });

    await t.test("no-parallel-extension readiness still runs first-use initialization before ready", () => {
      const f = fixture(createDriverShaderPreparation, { doubleSide: true, immediatelyReady: true });
      try {
        assert.equal(f.update(), "pending", "one initialized side leaves the other side pending");
        assert.equal(eventCount(f, "initialize"), 1);
        assert.equal(f.update(), "ready");
        assert.equal(eventCount(f, "initialize"), 2);
        assert(f.calls.every(call => call.kind !== "initialize" || call.program.ready));
      } finally { f.dispose(); }
    });

    await t.test("compile failures restore output target, cube face, mip, material side and live ownership", () => {
      const f = fixture(createDriverShaderPreparation, { doubleSide: true });
      try {
        const preserved = preserveScene(f);
        f.fail(new Error("compile failed"));
        assert.throws(() => f.update(), /compile failed/);
        assert.equal(f.material.side, THREE.DoubleSide); preserved();
        f.fail(undefined);
        assert.equal(f.update(), "pending"); complete(f); preserved();
      } finally { f.dispose(); }
    });

    await t.test("a replaced rig or changed selection cancels before touching its old program", () => {
      for (const replacement of ["registration", "selection"]) {
        const f = fixture(createDriverShaderPreparation);
        const material = new THREE.MeshStandardMaterial(), geometry = new THREE.BoxGeometry();
        const next = new THREE.Mesh(geometry, material); next.visible = false; f.parent.add(next);
        try {
          assert.equal(f.update(), "pending");
          f.programs.forEach(program => { program.isReady = () => { throw Error("disposed old program was polled"); }; });
          if (replacement === "registration") f.input.head = { withHeadVisible: render => render(), meshes: () => [next] };
          else f.select([next]);
          assert.equal(f.update(), "pending");
          complete(f);
          assert(f.calls.filter(call => call.kind === "initialize").every(call => call.program.material === material));
          assert.equal(f.disposals.length, 0);
        } finally { f.dispose(); geometry.dispose(); material.dispose(); }
      }
    });

    await t.test("scene/output changes and in-place native key changes prepare the replacement variant", () => {
      for (const change of ["output", "fog", "alpha"]) {
        const f = fixture(createDriverShaderPreparation);
        try {
          assert.equal(f.update(), "pending");
          const first = f.programs[0], polls = first.polls;
          if (change === "output") f.renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
          if (change === "fog") f.scene.fog = new THREE.FogExp2(0x223344, .01);
          if (change === "alpha") { f.material.alphaTest = .4; f.material.needsUpdate = true; first.ready = true; }
          assert.equal(f.update(), "pending");
          assert.equal(f.programs.length, 2, "the replacement configuration requests its actual native cache key");
          if (change !== "alpha") assert.equal(first.polls, polls, "configuration invalidation happens before old polling");
          assert.equal(f.programs[1].ready, false);
          complete(f);
          assert(f.calls.some(call => call.kind === "initialize" && call.program === f.programs[1]));
        } finally { f.dispose(); }
      }
    });

    await t.test("disabled or missing-head entry skips and cancels without disposing resources", () => {
      for (const disabled of ["disabled", "missing", "empty"]) {
        const f = fixture(createDriverShaderPreparation);
        const head = f.input.head;
        try {
          if (disabled === "disabled") f.input.enabled = false;
          else if (disabled === "missing") f.input.head = undefined;
          else f.select([]);
          assert.equal(f.update(), "ready"); assert.equal(eventCount(f, "compile"), 0);
          f.input.enabled = true; f.input.head = head; f.select([f.mesh]);
          assert.equal(f.update(), "pending");
          f.programs.forEach(program => { program.isReady = () => { throw Error("cancelled program was polled"); }; });
          if (disabled === "disabled") f.input.enabled = false;
          else if (disabled === "missing") f.input.head = undefined;
          else f.select([]);
          const calls = f.calls.length;
          assert.equal(f.update(), "ready"); assert.equal(f.calls.length, calls);
          assert.equal(f.disposals.length, 0);
        } finally { f.dispose(); }
      }
    });

    await t.test("an ordinary shader warning still permits a ready receipt", () => {
      const f = fixture(createDriverShaderPreparation);
      try {
        assert.equal(f.update(), "pending");
        f.programs[0].ready = true;
        f.programs[0].diagnostics = { runnable: true, programLog: "driver shader warning" };
        assert.equal(f.update(), "ready");
        assert.equal(eventCount(f, "initialize"), 1);
      } finally { f.dispose(); }
    });

    await t.test("link or context failure cannot produce a ready receipt", () => {
      const f = fixture(createDriverShaderPreparation);
      try {
        assert.equal(f.update(), "pending");
        f.programs[0].ready = true; f.programs[0].diagnostics = { runnable: false };
        assert.throws(() => f.update(), /failed to link/);
        f.loseContext(); assert.throws(() => f.update(), /context was lost/);
        f.input.enabled = false; assert.equal(f.update(), "ready");
        assert.equal(f.disposals.length, 0);
      } finally { f.dispose(); }
    });
  } finally { await vite.close(); }
});


test("the real first-frame gate prepares only an occupied driver under its existing cover", async t => {
  const dom = new JSDOM("<canvas></canvas>", { url: "http://localhost/", pretendToBeVisual: true });
  const previous = new Map(), paints = new Map(), resources = [];
  let sequence = 0, elapsed = 0, generation = 0, vite, root, store;
  const preview = process.env.AVENSKY_LOCAL_HUB_PREVIEW;
  process.env.AVENSKY_LOCAL_HUB_PREVIEW = "1";
  for (const [name, value] of Object.entries({ window: dom.window, document: dom.window.document,
    localStorage: dom.window.localStorage, IS_REACT_ACT_ENVIRONMENT: true,
    requestAnimationFrame: callback => { const id = ++sequence; paints.set(id, callback); return id; },
    cancelAnimationFrame: id => paints.delete(id) })) {
    previous.set(name, Object.getOwnPropertyDescriptor(globalThis, name));
    Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });
  }
  try {
    vite = await createServer({ mode: "staging", server: { middlewareMode: true, hmr: false, ws: false },
      optimizeDeps: { noDiscovery: true, include: [] }, appType: "custom", logLevel: "error" });
    const load = path => vite.ssrLoadModule("/src/" + path);
    const { FirstFrameReady } = await load("game/modes/tools/FirstFrameReady.ts");
    const { GarageWorldReveal } = await load("game/preview/GarageWorldReveal.tsx");
    const { captureWorldEntryTarget, recordAppliedPlayerCamera } = await load("game/modes/tools/worldEntryReadiness.ts");
    const { publishDriverEye, registerDriverHeadView } = await load("vehicles/drivers/driverEye.ts");
    const { VehiclePresentation } = await load("vehicles/VehicleReadiness.tsx");
    const { useUIStore: ui } = await load("store/menus/uiStore.ts");
    const { useNetworkStore: network } = await load("store/session/networkStore.ts");
    const { useWorldStore: world } = await load("store/world/worldStore.ts");
    const { useSocialStore: social } = await load("store/social/socialStore.ts");
    const { useGameStore: game } = await load("store/presentation/gameStore.ts");
    const { useHubStore: hub } = await load("game/hub/hubStore.ts");
    const { useCombatStore: combat } = await load("combat/combatStore.ts");
    const { useGarageParking: parking } = await load("game/preview/garageParkingStore.ts");
    const { usePreferencesStore: preferences } = await load("store/preferences/preferencesStore.ts");
    preferences.setState({ reducedMotion: true });
    const surface = { current: document.createElement("div") };
    const probe = rendererDouble(), canvas = document.querySelector("canvas");
    Object.assign(probe.renderer, { domElement: canvas, render() {}, setSize() {}, setPixelRatio() {}, getPixelRatio: () => 1 });
    extend(THREE); root = createRoot(canvas);
    await root.configure({ frameloop: "never", size: { width: 844, height: 390, top: 0, left: 0 }, gl: probe.renderer });
    probe.state.target = null; probe.state.face = 0; probe.state.mip = 0;
    const profile = { id: "shader-account", active_character_id: "shader-career" };
    const eye = [.36, 1.25, -.08];
    let entity, target, head;

    // Camera ownership itself is covered by world-entry-readiness.test.mjs.
    // Publish one stable applied pose here so this test isolates the new gate.
    function Presentation({ occupied, selectedHead, garage }) {
      useLayoutEffect(() => {
        const releaseEye = publishDriverEye("shader-driver", "brz", eye);
        const releaseHead = registerDriverHeadView("shader-driver", render => render(), () => [selectedHead]);
        return () => { releaseHead(); releaseEye(); };
      }, [selectedHead]);
      useFrame(({ camera, clock }) => {
        probe.frame(clock.elapsedTime);
        recordAppliedPlayerCamera(camera, clock.elapsedTime, "shader-driver", "brz", "FIRST_PERSON", occupied, eye);
      }, -100);
      return h(Fragment, null,
        garage ? h(GarageWorldReveal, { surface }) : h(FirstFrameReady, { target }),
        h(VehiclePresentation, { entityId: "shader-driver", vehicleId: "brz", state: "ready" },
          h("mesh", null, h("boxGeometry"), h("meshBasicMaterial"))),
        h("group", { name: "hub-avatar-shader-driver" },
          h("group", { userData: { hubActorId: "shader-driver" } },
            h("mesh", null, h("boxGeometry"), h("meshBasicMaterial")),
            h("primitive", { object: selectedHead, dispose: null }))));
    }
    const begin = async ({ occupied = true, covered = true, departure = false, garage = false } = {}) => {
      generation++;
      const geometry = new THREE.BoxGeometry(), material = new THREE.MeshStandardMaterial({ name: "entry-head-" + generation });
      head = new THREE.Mesh(geometry, material); head.visible = false; resources.push(geometry, material);
      entity = { id: "shader-driver", vehicle_id: "brz", position: [0, .43, 0], rotation: [0, 0, 0, 1],
        driver: occupied ? { female: true } : undefined, health: { defeated: false } };
      await act(async () => {
        social.setState({ view: { profile, worlds: [{ id: 7, map: "harbor_gate", walkable: false }],
          alpha: { active: { world_id: 7, mode: "sandbox", hero: "brz" } } } });
        network.setState({ connected: true, playerId: "shader-driver", room_id: 7, worldMap: "harbor_gate",
          snapshot: { tick: generation, entities: [entity] } });
        world.setState({ map: { map_id: "harbor_gate", cell: [100, 100], layout: { kind: "fixed_grid", origin: [0, 0] },
          surface: { road_y: 0 }, collider_chunks: [] } });
        game.setState({ camera: "FIRST_PERSON", editor: false });
        hub.setState({ world: null, tick: -1, actors: {} });
        combat.setState({ enabled: false, scope: false });
        parking.setState({ committingDeparture: departure, departureTarget: null });
        ui.setState({ screen: "sandbox", isModeLoading: covered, mainWorldError: null });
        target = captureWorldEntryTarget(); assert(target);
        if (departure) parking.setState({ departureTarget: target });
        store = root.render(h(Presentation, { key: generation, occupied, selectedHead: head, garage }));
      });
    };
    const frames = async (count = 1) => act(async () => {
      for (let i = 0; i < count; i++) store.getState().advance(elapsed += .1, false);
    });
    const paint = async () => act(async () => {
      const callbacks = [...paints.values()]; paints.clear(); callbacks.forEach(callback => callback());
    });

    await t.test("the mounted rain material encodes its RGB for each draw and preserves transparency", async () => {
      const { WorldRain } = await load("world/WorldRain.tsx");
      const rain = { current: null };
      await act(async () => root.render(h(WorldRain, { rainRef: rain })));
      const mesh = rain.current, material = mesh.material;
      assert(material.isRawShaderMaterial && material.transparent && !material.depthWrite && !material.toneMapped);
      const camera = new THREE.PerspectiveCamera(), target = new THREE.WebGLRenderTarget(8, 4, { type: THREE.HalfFloatType });
      try {
        const linear = [.63, .78, .93];
        const srgb = linear.map(n => 1.055 * n ** (1 / 2.4) - .055);
        for (const [output, expected] of [[null, srgb], [target, linear], [null, srgb]]) {
          probe.state.target = output;
          mesh.onBeforeRender(probe.renderer, mesh.parent, camera, mesh.geometry, material);
          const rgb = material.uniforms.tint.value.toArray();
          assert(rgb.every((value, i) => Math.abs(value - expected[i]) < 2e-5), "each draw uses its output encoding");
          assert.equal(material.blending, THREE.NormalBlending);
        }
      } finally { probe.state.target = null; target.dispose(); }
    });

    await t.test("a ready local presentation remains covered until its head programs are initialized", async () => {
      await begin(); await frames(); await paint();
      assert.equal(ui.getState().isModeLoading, true);
      assert(eventCount(probe, "compile") > 0);
      assert.equal(eventCount(probe, "initialize"), 0);
      for (let i = 0; i < 16 && ui.getState().isModeLoading; i++) {
        probe.programs.forEach(program => { program.ready = true; });
        await frames(); await paint();
      }
      assert.equal(ui.getState().isModeLoading, false);
      assert.equal(ui.getState().screen, "sandbox");
      assert.equal(game.getState().camera, "FIRST_PERSON");
      assert.equal(head.visible, false, "entry never unmasks the local head for a visible frame");
      assert(eventCount(probe, "initialize") > 0);
    });

    await t.test("same-world death without a loading cover starts no preparation or stale polling", async () => {
      const before = probe.calls.length;
      probe.programs.forEach(program => { program.isReady = () => { throw Error("ordinary death polled an entry program"); }; });
      await act(async () => network.setState({ snapshot: { tick: ++generation,
        entities: [{ ...entity, health: { defeated: true } }] } }));
      await frames(3); await paint();
      assert.equal(probe.calls.length, before);
      assert.equal(ui.getState().isModeLoading, false);
      assert.equal(ui.getState().screen, "sandbox");
    });

    await t.test("an empty driver seat reveals normally even with a retained head registration", async () => {
      const before = eventCount(probe, "compile");
      await begin({ occupied: false }); await frames(); await paint();
      assert.equal(ui.getState().isModeLoading, false);
      assert.equal(eventCount(probe, "compile"), before);
    });

    await t.test("the actual garage reveal retains pending preparation and completes after initialization", async () => {
      await begin({ covered: false, departure: true, garage: true }); await frames(); await paint();
      assert.equal(parking.getState().committingDeparture, true);
      const compiling = eventCount(probe, "compile");
      await frames(3); await paint();
      assert.equal(eventCount(probe, "compile"), compiling, "holding the garage must not reset the pending program job");
      assert.equal(parking.getState().committingDeparture, true);
      const pending = probe.programs.filter(program => program.material === head.material);
      assert(pending.length > 0);
      pending.forEach(program => { program.ready = true; });
      for (let i = 0; i < 16 && parking.getState().committingDeparture; i++) { await frames(); await paint(); }
      assert.equal(parking.getState().committingDeparture, false);
      assert.equal(parking.getState().departureTarget, null);
      assert.equal(ui.getState().screen, "sandbox"); assert.equal(head.visible, false);
    });

    await t.test("ending the garage cover cancels pending preparation", async () => {
      const before = eventCount(probe, "compile");
      await begin({ covered: false, departure: true, garage: true }); await frames();
      assert(eventCount(probe, "compile") > before);
      const pending = probe.programs.filter(program => program.material === head.material);
      assert(pending.length > 0);
      pending.forEach(program => { program.isReady = () => { throw Error("closed departure polled a program"); }; });
      await act(async () => parking.setState({ committingDeparture: false }));
      const calls = probe.calls.length;
      await frames(); await paint();
      assert.equal(probe.calls.length, calls);
      assert.equal(ui.getState().screen, "sandbox");
    });

    await t.test("a ready driver reveals the connected world while an optional rain program is still pending", async () => {
      await begin();
      const scene = store.getState().scene;
      const rain = new THREE.LineSegments(new THREE.BufferGeometry(), new THREE.ShaderMaterial());
      rain.name = "world-rain"; rain.visible = false; scene.add(rain);
      const originalMaterial = rain.material, replacement = new THREE.ShaderMaterial();
      try {
        await frames(4);
        const driver = probe.programs.find(program => program.material === head.material);
        const weather = probe.programs.find(program => program.material === rain.material);
        assert(driver && weather, "use an actual pending weather job alongside the mandatory driver");
        const polls = weather.polls;
        driver.ready = true;
        rain.material = replacement;
        await frames(); await paint();
        assert(!probe.programs.some(program => program.material === replacement),
          "the reveal frame cannot launch even a newly selected weather material");
        assert.equal(weather.polls, polls, "the reveal never polls pending weather");
        assert.equal(ui.getState().screen, "sandbox"); assert.equal(ui.getState().isModeLoading, false);
        assert.equal(ui.getState().mainWorldError, null);
        assert.equal(weather.ready, false);
        const afterReveal = probe.calls.length;
        await frames(2); await paint();
        assert.equal(probe.calls.length, afterReveal, "revealing ends all entry preparation");
      } finally {
        scene.remove(rain); rain.geometry.dispose(); originalMaterial.dispose(); replacement.dispose();
      }
    });

    await t.test("an actual shader link failure uses the existing entry retry path", async () => {
      await begin(); await frames();
      const pending = probe.programs.filter(program => program.material === head.material);
      assert(pending.length > 0);
      pending.forEach(program => { program.ready = true; program.diagnostics = { runnable: false }; });
      const originalWarn = console.warn, warnings = [];
      console.warn = (...args) => warnings.push(args);
      try { await frames(); await paint(); } finally { console.warn = originalWarn; }
      assert.equal(ui.getState().screen, "main");
      assert.equal(ui.getState().isModeLoading, false);
      assert.match(ui.getState().mainWorldError, /could not finish loading/);
      assert.equal(warnings.length, 1);
    });
  } finally {
    if (root) await act(async () => root.unmount());
    resources.forEach(resource => resource.dispose());
    await vite?.close(); dom.window.close();
    if (preview === undefined) delete process.env.AVENSKY_LOCAL_HUB_PREVIEW; else process.env.AVENSKY_LOCAL_HUB_PREVIEW = preview;
    for (const [name, descriptor] of previous) {
      if (descriptor) Object.defineProperty(globalThis, name, descriptor); else delete globalThis[name];
    }
  }
});
