import test from "node:test";
import {execFileSync} from "node:child_process";
import {writeFileSync} from "node:fs";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import { createServer } from "vite";
import { act, createElement as h, useRef } from "react";
import { createRoot } from "react-dom/client";
import { SpotLight } from "three";
import { createStarterRelayAudio } from "../src/ui/Cockpit/starterRelayAudio.ts";
import { applyHeadlightBeam } from "../src/vehicles/tools/headlightBeam.ts";

const captureRevision = () => execFileSync("git", ["rev-parse","HEAD"], {
  cwd:new URL("../../",import.meta.url), encoding:"utf8",
}).trim();
function saveSimulatedCapture(path, capture) {
  if (path) writeFileSync(path, JSON.stringify({...capture,basis:"simulated-dom"}), {flag:"wx"});
}

test("relay clicks share one scheduler and stop all voices on confirmed release", () => {
  const timers = new Map(),
    voices = [];
  let next = 0,
    closed = false;
  const parameter = { setValueAtTime() {}, exponentialRampToValueAtTime() {} };
  const context = {
    state: "running",
    currentTime: 4,
    destination: {},
    createOscillator() {
      const voice = {
        frequency: parameter,
        stops: 0,
        connect(node) {
          return node;
        },
        start() {},
        stop() {
          this.stops++;
        },
        disconnect() {},
      };
      voices.push(voice);
      return voice;
    },
    createGain() {
      return {
        gain: parameter,
        connect() {
          return this;
        },
        disconnect() {},
      };
    },
    close() {
      closed = true;
      return Promise.resolve();
    },
  };
  const audio = createStarterRelayAudio(
    () => context,
    (callback) => {
      timers.set(++next, callback);
      return next;
    },
    (id) => timers.delete(id),
  );
  const a = Symbol(),
    b = Symbol();
  audio.unlock();
  assert.equal(timers.size, 0, "unlocking alone cannot invent cranking");
  audio.setCranking(a, true);
  audio.setCranking(b, true);
  assert.equal(timers.size, 1);
  assert.equal(voices.length, 1);
  [...timers.values()][0]();
  assert.equal(voices.length, 2);
  audio.setCranking(a, false);
  assert.equal(timers.size, 1);
  audio.setCranking(b, false);
  assert.equal(timers.size, 0);
  assert.ok(voices.every((v) => v.stops >= 2));
  audio.dispose();
  assert.equal(closed, true);
});

test("the starter recording only reaches ignition after a confirmed held crank", async () => {
  const sources = [];
  const context = {
    state: "running", currentTime: 0, destination: {}, decodeAudioData() {},
    createBufferSource() {
      const src = {
        connect(gain) { this.gain = gain.gain; return gain; },
        start(...times) { this.times = times; }, stop(end) { this.end = end; },
        disconnect() { this.released = true; },
      };
      sources.push(src);
      return src;
    },
    createGain: () => ({
      connect() {}, disconnect() {},
      gain: {
        setValueAtTime(v) { this.value = v; },
        linearRampToValueAtTime(v) { this.value = v; },
        exponentialRampToValueAtTime(v, time) { this.fade = [v, time]; },
        cancelScheduledValues() {},
      },
    }),
  };
  let complete, requests = 0;
  const load = () => new Promise(resolve => { requests++; complete = resolve; });
  const sound = createStarterRelayAudio(() => context, undefined, undefined, load);
  const owner = Symbol(), second = Symbol();
  sound.unlock();
  sound.unlock();
  assert.equal(requests, 1);
  sound.setCranking(owner, false);
  complete({ duration: 11 });
  await Promise.resolve();
  sound.setCranking(owner, false, true);
  sound.setCranking(owner, true, false, 0);
  assert.equal(sources.length, 0, "late decode, existing idle and mute stay silent");
  sound.setCranking(owner, true, false, .5);
  sound.setCranking(second, true);
  assert.equal(sources.length, 1);
  assert.equal(sources[0].loop, true);
  assert.ok(sources[0].loopEnd < .6 && sources[0].loopStart > 0);
  assert.ok(sources[0].gain.value < .25);
  sound.setCranking(second, false);
  assert.equal(sources[0].end, undefined);
  sound.setCranking(owner, false);
  assert.equal(sources[0].end, .02);
  assert.equal(sources.length, 1, "early release cannot play the catch");
  sound.setCranking(owner, true);
  context.currentTime = .5;
  sound.setCranking(owner, false, true);
  sound.setCranking(owner, false, true);
  assert.equal(sources.length, 3, "one new pull and one successful catch");
  const catchSound = sources[2];
  assert.ok(catchSound.times[1] > sources[1].loopEnd);
  assert.ok(catchSound.times[2] < 2);
  assert.deepEqual(catchSound.gain.fade, [.0001, .5 + catchSound.times[2]]);
  sound.setCranking(owner, false, true, 0);
  assert.equal(catchSound.end, .52);
  for (const source of sources) { source.onended(); assert.ok(source.released); }
});

test("existing lamps raise and brighten for high beams, then restore exact low-beam settings", () => {
  const lamp = new SpotLight(0xffffff, 5, 40);
  lamp.position.y = 0.7;
  lamp.target.position.y = -0.6;
  lamp.castShadow = true;
  applyHeadlightBeam(lamp, false, false);
  assert.equal(lamp.intensity, 0);
  assert.equal(lamp.shadow.autoUpdate, false);
  applyHeadlightBeam(lamp, true, true);
  assert.equal(lamp.visible, true);
  assert.equal(lamp.shadow.autoUpdate, true);
  assert.equal(lamp.intensity, 9);
  assert.equal(lamp.distance, 60);
  assert.ok(lamp.target.position.y > 0.7);
  applyHeadlightBeam(lamp, true, true); // repeated frames cannot compound brightness
  assert.equal(lamp.intensity, 9);
  applyHeadlightBeam(lamp, true, false);
  assert.equal(lamp.intensity, 5);
  assert.equal(lamp.distance, 40);
  assert.equal(lamp.target.position.y, -0.6);
  lamp.shadow.needsUpdate = true;
  applyHeadlightBeam(lamp, false, false);
  assert.equal(lamp.visible, true, "power changes preserve the shader's light count");
  assert.equal(lamp.castShadow, true);
  assert.equal(lamp.intensity, 0);
  assert.equal(lamp.shadow.autoUpdate, false);
  assert.equal(lamp.shadow.needsUpdate, false);
  applyHeadlightBeam(lamp, true, false);
  assert.equal(lamp.intensity, 5);
  assert.equal(lamp.shadow.autoUpdate, true);
});

test("physical switches release contact independently of their confirmed system state", async (t) => {
  const dom = new JSDOM('<div id="root"></div>', {
      url: "http://localhost/",
      pretendToBeVisual: true,
    }),
    old = new Map();
  for (const [key, value] of Object.entries({
    window: dom.window,
    document: dom.window.document,
    navigator: dom.window.navigator,
    HTMLElement: dom.window.HTMLElement,
    Event: dom.window.Event,
    CustomEvent: dom.window.CustomEvent,
    localStorage: dom.window.localStorage,
    requestAnimationFrame: dom.window.requestAnimationFrame.bind(dom.window),
    cancelAnimationFrame: dom.window.cancelAnimationFrame.bind(dom.window),
    IS_REACT_ACT_ENVIRONMENT: true,
  })) {
    old.set(key, Object.getOwnPropertyDescriptor(globalThis, key));
    Object.defineProperty(globalThis, key, {
      configurable: true,
      writable: true,
      value,
    });
  }
  const server = await createServer({
    server: { middlewareMode: true, hmr: false, ws: false, watch: null },
    appType: "custom",
    logLevel: "error",
  });
  let root;
  try {
    const load = (path) => server.ssrLoadModule("/src/" + path);
    const { useInputStore: input } = await load("store/input/inputStore.ts"),
      { useVehicleTelemetryStore: telemetry } = await load(
        "store/telemetry/vehicleTelemetryStore.ts",
      ),
      { useUIStore: ui } = await load("store/menus/uiStore.ts"),
      { useNetworkStore: network } = await load(
        "store/session/networkStore.ts",
      ),
      { HEADLIGHT_FLASH: FLASH, reviseCabin } = await load(
        "store/input/protocol/cabinMasks.ts",
      );
    ui.setState({ screen: "sandbox", overlay: null, isModeLoading: false });
    network.setState({ connected: true });
    const live = (patch = {}) =>
      telemetry.setState({
        data: {
          ...telemetry.getState().data,
          signal: "live",
          speedKph: 0,
          tcsEnabled: true,
          absEnabled: true,
          cockpitMask: 192,
          cabinMask: 4 | 4096 | (2 << 10),
          config: { ...telemetry.getState().data.config, cockpitVersion: 6 },
          ...patch,
        },
      });
    live();
    root = createRoot(document.getElementById("root"));
    const render = async (Component) => {
      await act(async () => root.render(null));
      await act(async () => root.render(h(Component)));
    };
    const by = (label) => document.querySelector(`[aria-label="${label}"]`);
    const pointer = async (label, type, id = 4, pointerType = "mouse") =>
      act(async () => {
        const event = new Event(type, { bubbles: true, cancelable: true });
        Object.assign(event, {
          pointerId: id,
          pointerType,
          button: 0,
          clientX: 0,
          clientY: 0,
        });
        by(label).dispatchEvent(event);
      });
    const key = async (label, type, value, repeat = false) =>
      act(async () =>
        by(label).dispatchEvent(
          new dom.window.KeyboardEvent(type, {
            key: value,
            code: value === " " ? "Space" : value,
            bubbles: true,
            cancelable: true,
            repeat,
          }),
        ),
      );
    await t.test("the recorder offers a retry for gestures the server cannot replay", async ctx => {
      const {DrivingControlCapture}=await server.ssrLoadModule("/tests/fixtures/driving-control-capture.jsx");
      let ms=0, sample;
      ctx.mock.method(performance,"now",()=>ms);
      ctx.mock.method(globalThis,"setInterval",fn=>{sample=fn;return 1001;});
      ctx.mock.method(globalThis,"clearInterval",()=>{});
      await render(()=>h(DrivingControlCapture,{vehicle:{kind:"car",speed:19},revision:"a".repeat(40)}));
      const axes=(steer,handbrake)=>input.getState().setAnalogFromSource("keyboard",{steer,handbrake});
      const button=[...document.querySelectorAll("button")].find(b=>b.textContent==="Record controls");
      for (const [start,turn,pull,end,message,firstTurnTick=1] of [
        [0,0,1,0,/steer/i], [1,1,1,0,/start.*neutral/i],
        [0,1,0,0,/tap/i], [0,1,1,1,/release/i],
        // The cable is fully released before either turn starts at 1000 ms.
        [0,-1,1,0,/while steering/i,10], [0,1,1,0,/while steering/i,10],
      ]) {
        await act(async()=>{axes(start,0);button.click();});
        if (!start) {
          for (let tick=1;tick<=30;tick++) {
            ms+=100;
            const steer=tick===30 ? end : (tick>=firstTurnTick ? turn : 0);
            await act(async()=>{axes(steer,tick===5?pull:0);sample();});
          }
        }
        assert.ok(!document.querySelector("a[download]"),"invalid gesture was offered for replay");
        assert.match(document.querySelector("[role=status]").textContent,message);
        assert.equal(button.disabled,false);
        await act(async()=>axes(0,0));
        ms+=300;
      }
      await act(async()=>root.render(null));
    });
    await t.test("a coarse timer cannot export a keyboard trace with duplicate replay times", async ctx => {
      const {DrivingControlCapture} = await server.ssrLoadModule("/tests/fixtures/driving-control-capture.jsx");
      let elapsed = 0, resolution = 100, sample;
      ctx.mock.method(performance, "now", () => Math.floor(elapsed / resolution) * resolution);
      ctx.mock.method(globalThis, "setInterval", fn => { sample = fn; return 1001; });
      ctx.mock.method(globalThis, "clearInterval", () => { sample = undefined; });
      await render(() => h(DrivingControlCapture, {vehicle:{kind:"car", speed:19}, revision:captureRevision()}));
      const button = [...document.querySelectorAll("button")].find(b => b.textContent === "Record controls");
      for (resolution of [100, 1]) {
        await act(async () => button.click());
        for (let tick = 1; tick <= 150; tick++) {
          elapsed += 20;
          await act(async () => {
            input.getState().setAnalogFromSource("keyboard", {
              steer: tick >= 10 && tick < 30 ? 1 : 0, handbrake: tick === 15 ? 1 : 0,
            });
            sample?.();
          });
        }
        const link = document.querySelector("a[download]");
        if (resolution === 100) {
          assert.equal(Boolean(link), false, "native replay requires strictly increasing sample times");
          assert.match(document.querySelector("[role=status]").textContent, /clock|timer/i);
        } else {
          const {samples} = await (await fetch(link.href)).json();
          assert.equal(samples.length, 151);
          assert.ok(samples.every(([ms], index) => ms === index * 20));
        }
        assert.equal(button.disabled, false);
      }
      await act(async () => root.render(null));
    });
    await t.test("focus loss between samples invalidates the gesture and permits a new recording", async ctx => {
      const { DrivingControlCapture } = await server.ssrLoadModule("/tests/fixtures/driving-control-capture.jsx");
      let now = 0, sample;
      ctx.mock.method(performance, "now", () => now);
      ctx.mock.method(globalThis, "setInterval", fn => { sample = fn; return 1001; });
      ctx.mock.method(globalThis, "clearInterval", () => { sample = undefined; });
      let hidden = false;
      ctx.mock.getter(document, "hidden", () => hidden);
      await render(() => h(DrivingControlCapture, {vehicle:{kind:"car",speed:19}, revision:"a".repeat(40)}));
      const button = [...document.querySelectorAll("button")].find(b => b.textContent === "Record controls");
      const axes = (steer, handbrake) => input.getState().setAnalogFromSource("keyboard", {steer,handbrake});
      for (const interruption of ["blur", "hidden", "uninterrupted"]) {
        await act(async () => { axes(0, 0); button.click(); });
        for (let tick = 1; tick <= 30; tick++) {
          now += 100;
          await act(async () => {
            axes(tick < 8 ? 1 : 0, tick === 5 ? 1 : 0);
            sample?.();
            if (tick === 5 && interruption === "blur") {
              window.dispatchEvent(new Event("blur"));
              window.dispatchEvent(new Event("focus"));
            }
            if (tick === 5 && interruption === "hidden") {
              hidden = true;
              document.dispatchEvent(new Event("visibilitychange"));
              hidden = false;
              document.dispatchEvent(new Event("visibilitychange"));
            }
          });
        }
        assert.equal(Boolean(document.querySelector("a[download]")), interruption === "uninterrupted", interruption);
        assert.equal(button.disabled, false);
        if (interruption !== "uninterrupted") {
          assert.match(document.querySelector("[role=status]").textContent, /interrupted/i);
        }
        now += 300;
      }
      await act(async () => root.render(null));
    });
    await t.test("a controller disconnect cancels its recording and permits a clean retry", async ctx => {
      const {DrivingControlCapture}=await server.ssrLoadModule("/tests/fixtures/driving-control-capture.jsx");
      let ms=0, sample;
      ctx.mock.method(performance,"now",()=>ms);
      ctx.mock.method(globalThis,"setInterval",fn=>{sample=fn;return 1001;});
      ctx.mock.method(globalThis,"clearInterval",()=>{sample=undefined;});
      await render(()=>h(DrivingControlCapture,{vehicle:{kind:"car",speed:19},revision:captureRevision()}));
      const button=[...document.querySelectorAll("button")].find(b=>b.textContent==="Record controls");
      const select=document.querySelector("select");
      for (const [device,disconnect,ready] of [["gamepad",true,false],["gamepad",false,true],["keyboard",true,true]]) {
        await act(async()=>{
          select.value=device;
          select.dispatchEvent(new Event("change",{bubbles:true}));
        });
        await act(async()=>button.click());
        for (let tick=1;tick<=30;tick++) {
          ms+=100;
          await act(async()=>{
            input.getState().setAnalogFromSource(device,{steer:tick<=6?1:0,handbrake:tick===5?1:0});
            sample?.();
            if (disconnect && tick===6) {
              input.getState().releaseInputSource("gamepad");
              window.dispatchEvent(new Event("gamepaddisconnected"));
            }
          });
        }
        assert.equal(Boolean(document.querySelector("a[download]")),ready,device);
        if (!ready) assert.match(document.querySelector("[role=status]").textContent,/disconnect/i);
        if (device==="gamepad" && ready) {
          const result=await (await fetch(document.querySelector("a[download]").href)).json();
          assert.equal(result.device,"gamepad");
          saveSimulatedCapture(process.env.AVENSKY_GAMEPAD_TEST_OUTPUT,result);
        }
        ms+=300;
      }
      await act(async()=>root.render(null));
    });
    await t.test("standard gamepad polls carry opposite stick turns and a between-sample B tap into the replay", async ctx => {
      const {GameController}=await load("controls/GameController.ts");
      const {DrivingControlCapture}=await server.ssrLoadModule("/tests/fixtures/driving-control-capture.jsx");
      const revision=captureRevision();
      const pad={connected:true,index:1,id:"synthetic standard pad",mapping:"standard",axes:[0,0,0,0],
        buttons:Array.from({length:17},()=>({pressed:false,value:0}))};
      const descriptor=Object.getOwnPropertyDescriptor(navigator,"getGamepads");
      Object.defineProperty(navigator,"getGamepads",{configurable:true,value:()=>[null,pad]});
      let now=10000, poll, sample;
      ctx.mock.method(document,"hasFocus",()=>true);
      ctx.mock.method(performance,"now",()=>now);
      ctx.mock.method(globalThis,"requestAnimationFrame",fn=>{poll=fn;return 1;});
      ctx.mock.method(globalThis,"cancelAnimationFrame",()=>{});
      ctx.mock.method(globalThis,"setInterval",fn=>{sample=fn;return 2;});
      ctx.mock.method(globalThis,"clearInterval",()=>{});
      try {
        await render(()=>h("div",null,h(GameController),h(DrivingControlCapture,{vehicle:{kind:"car",speed:19},revision})));
        const selector=document.querySelector("select");
        await act(async()=>{
          selector.value="gamepad";
          selector.dispatchEvent(new Event("change",{bubbles:true}));
          poll();
        });
        for (const sign of [-1,1]) {
          const start=now;
          const record=[...document.querySelectorAll("button")].find(b=>b.textContent==="Record controls");
          await act(async()=>record.click());
          for (let ms=10;ms<=3000;ms+=10) {
            now=start+ms;
            pad.axes[0]=ms>=160 && ms<700 ? sign*.65 : 0;
            pad.buttons[1]={pressed:ms===310,value:Number(ms===310)};
            await act(async()=>{ poll(); if (ms%20===0) sample(); });
          }
          const link=document.querySelector('a[download="frs-gamepad-controls.json"]');
          assert.ok(link,document.querySelector("[role=status]").textContent);
          const capture=await (await fetch(link.href)).json();
          assert.equal(capture.device,"gamepad");
          assert.equal(capture.samples.length,151);
          assert.ok(capture.samples.every(row=>row[4]===0));
          const pulls=capture.samples.filter(row=>row[5]===1);
          assert.deepEqual(pulls.map(row=>row[0]),[320,340,360]);
          assert.ok(pulls.every(row=>Math.abs(row[1]-sign*.65)<1e-6));
          assert.deepEqual(capture.samples.at(-1).slice(1),[0,0,0,0,0]);
          const output=sign<0 ? process.env.AVENSKY_PAD_LEFT_TEST_OUTPUT : process.env.AVENSKY_PAD_RIGHT_TEST_OUTPUT;
          saveSimulatedCapture(output,capture);
          now+=300;
        }
      } finally {
        await act(async()=>root.render(null));
        if (descriptor) Object.defineProperty(navigator,"getGamepads",descriptor);
        else delete navigator.getGamepads;
      }
    });
    await t.test("a keyboard recording rejects a buffered gamepad tap between samples", async ctx => {
      const {DrivingControlCapture}=await server.ssrLoadModule("/tests/fixtures/driving-control-capture.jsx");
      let now=1000, sample;
      ctx.mock.method(performance,"now",()=>now);
      ctx.mock.method(globalThis,"setInterval",fn=>{sample=fn;return 1001;});
      ctx.mock.method(globalThis,"clearInterval",()=>{sample=undefined;});
      await render(()=>h(DrivingControlCapture,{vehicle:{kind:"car",speed:19},revision:"a".repeat(40)}));
      const button=[...document.querySelectorAll("button")].find(b=>b.textContent==="Record controls");
      await act(async()=>button.click());
      for (let tick=1;tick<=30;tick++) {
        now+=100;
        await act(async()=>{
          input.getState().setAnalogFromSource("keyboard",{steer:tick<8?1:0});
          if (tick===5) {
            input.getState().setAnalogFromSource("gamepad",{handbrake:1});
            input.getState().setAnalogFromSource("gamepad",{handbrake:0});
          }
          sample?.();
        });
      }
      assert.ok(!document.querySelector("a[download]"),"mixed recording was labeled keyboard");
      assert.match(document.querySelector("[role=status]").textContent,/gamepad/i);
      await act(async()=>root.render(null));
    });
    await t.test("a cancelled touch pull is discarded and a two-pointer retry records steering and cable release", async ctx => {
      const {DrivingControlCapture} = await server.ssrLoadModule("/tests/fixtures/driving-control-capture.jsx");
      const {TouchStick} = await load("controls/TouchControls.tsx");
      let ms = 0, sample;
      // A fractional origin can make the retry's last tick fall just short of 3000 ms.
      const start = Math.ceil(performance.now());
      ctx.mock.method(performance,"now",()=>start+ms);
      ctx.mock.method(globalThis,"setInterval",fn=>{sample=fn; return 1001;});
      ctx.mock.method(globalThis,"clearInterval",()=>{});
      live({speedKph:68.4});
      await render(()=>h("div",null,
        h(TouchStick,{axis:"steer",wheel:true}),
        h(DrivingControlCapture,{vehicle:{kind:"car",speed:19},revision:captureRevision()})));
      const wheel=by("Steering wheel");
      ctx.mock.method(wheel,"getBoundingClientRect",()=>({x:-130,y:-100,width:200,height:200}));
      const select=document.querySelector("select");
      await act(async()=>{
        select.value="touch";
        select.dispatchEvent(new Event("change",{bubbles:true}));
      });
      const record=[...document.querySelectorAll("button")].find(b=>b.textContent==="Record controls");
      for (const release of ["pointercancel","pointerup"]) {
        const began=ms;
        await act(async()=>record.click());
        for (let elapsed=20;elapsed<=3000;elapsed+=20) {
          ms=began+elapsed;
          if (elapsed===180) await pointer("Steering wheel","pointerdown",1,"touch");
          if (elapsed===320) await pointer("Parking brake","pointerdown",2,"touch");
          if (elapsed===400) await pointer("Parking brake",release,2,"touch");
          if (elapsed===720) await pointer("Steering wheel","pointerup",1,"touch");
          if (record.disabled) await act(async()=>sample());
        }
        if (release==="pointercancel") {
          assert.ok(!document.querySelector("a[download]"),"cancelled cable gesture was exported");
          assert.match(document.querySelector("[role=status]").textContent,/touch.*cancel/i);
          assert.equal(record.disabled,false);
        }
      }
      const link=document.querySelector('a[download="frs-touch-controls.json"]');
      assert.ok(link,document.querySelector("[role=status]").textContent);
      const result=await (await fetch(link.href)).json();
      const pull=result.samples.filter(row=>row[4]===1);
      assert.deepEqual(pull.map(row=>row[0]),[320,340,360,380]);
      assert.ok(pull.every(row=>row[1]>.14 && row[5]===1));
      saveSimulatedCapture(process.env.AVENSKY_TOUCH_TEST_OUTPUT,result);
      await act(async()=>root.render(null));
      live();
    });
    for (const automatedKeyboard of [false,true]) await t.test(
      `keyboard tap between samples carries ${automatedKeyboard ? "automated" : "operator fixture"} provenance`, async (ctx) => {
      const {DrivingControlCapture}=await server.ssrLoadModule("/tests/fixtures/driving-control-capture.jsx");
      const vehicle={kind:"car",speed:19};
      const now=Math.ceil(performance.now());
      let ms=0, sample;
      ctx.mock.method(performance,"now",()=>now+ms);
      ctx.mock.method(globalThis,"setInterval",fn=>{sample=fn;return 1001;});
      ctx.mock.method(globalThis,"clearInterval",()=>{});
      ctx.mock.method(document,"hasFocus",()=>true);
      const revision=captureRevision();
      await render(()=>h(DrivingControlCapture,{vehicle,revision,automatedKeyboard}));
      const button=[...document.querySelectorAll("button")].find(b=>b.textContent==="Record controls");
      await act(async()=>button.click());
      const event=(type,code)=>window.dispatchEvent(new dom.window.KeyboardEvent(type,{code,bubbles:true,cancelable:true}));
      for (ms=20;ms<=3000;ms+=20) {
        await act(async()=>{
          if (ms===180) event("keydown","KeyD");
          if (ms===300) { event("keydown","KeyB"); event("keyup","KeyB"); }
          if (ms===700) event("keyup","KeyD");
          sample();
        });
      }
      const link=document.querySelector('a[download="frs-keyboard-controls.json"]');
      assert.ok(link,document.querySelector("[role=status]")?.textContent);
      const result=await (await fetch(link.href)).json();
      assert.equal(result.basis,automatedKeyboard ? "simulated-dom" : "browser-sample");
      assert.equal(result.inputOrigin,automatedKeyboard ? "playwright-keyboard" : undefined);
      assert.equal(result.revision,revision);
      assert.equal(result.device,"keyboard");
      assert.equal(result.samples.length,151);
      assert.ok(result.samples.every(row=>row[4]===0));
      const pulls=result.samples.filter(row=>row[5]===1);
      assert.deepEqual(pulls.map(row=>row[0]),[300,320,340]);
      // The press starts at 180 ms, exactly on a sample. No prior time belongs to it.
      assert.equal(result.samples.find(row=>row[0]===180)[1],0);
      assert.deepEqual(pulls.map(row=>Math.round(row[1]*100)),[40,56,72]);
      assert.equal(result.samples.find(row=>row[0]===440)[1],1);
      assert.equal(result.samples.find(row=>row[0]===700)[1],0);
      if (!automatedKeyboard) saveSimulatedCapture(process.env.AVENSKY_CONTROL_TEST_OUTPUT,result);
      await act(async()=>root.render(null));
    });
    await t.test(
      "TCS contact clears on release, pointer cancellation, keyup and blur while enabled state remains accessible",
      async () => {
        const { DriveAssists } = await load("ui/Cockpit/DriveAssists.tsx");
        await render(DriveAssists);
        const label = "Toggle TCS";
        await act(async () => by(label).focus());
        await pointer(label, "pointerdown");
        assert.notEqual(document.activeElement, by(label));
        assert.equal(by(label).dataset.hudHeld, "true");
        await pointer(label, "pointerup");
        assert.equal(by(label).hasAttribute("data-hud-held"), false);
        assert.equal(by(label).getAttribute("aria-pressed"), "true");
        await pointer(label, "pointerdown");
        await pointer(label, "pointercancel");
        assert.equal(by(label).hasAttribute("data-hud-held"), false);
        await act(async () => by(label).focus());
        await key(label, "keydown", " ");
        assert.equal(by(label).dataset.hudHeld, "true");
        await key(label, "keyup", " ");
        assert.equal(by(label).hasAttribute("data-hud-held"), false);
        await pointer(label, "pointerdown");
        await act(async () => window.dispatchEvent(new Event("blur")));
        assert.equal(by(label).hasAttribute("data-hud-held"), false);
      },
    );
    await t.test(
      "a held light cap flashes without a separate label or a rotary change on release",
      async () => {
        const { ColumnStalks } = await load("ui/Cockpit/ColumnStalks.tsx");
        await render(ColumnStalks);
        const label = "Lights and turn signal stalk";
        assert.equal(by("Hold to flash high beams"), null);
        assert.equal(document.querySelector('[data-hud-held="true"]'), null);
        await act(async () =>
          input.getState().setInput({ cabin_mask: undefined }),
        );
        const later = window.setTimeout,
          clear = window.clearTimeout,
          timers = new Map();
        let next = 0;
        window.setTimeout = (fn, ms) => {
          timers.set(++next, { fn, ms });
          return next;
        };
        window.clearTimeout = (id) => timers.delete(id);
        const hold = async () =>
          act(async () => {
            const entry = [...timers].find(([, v]) => v.ms === 220);
            assert.ok(entry);
            timers.delete(entry[0]);
            entry[1].fn();
          });
        try {
          const rotary = input.getState().input.cockpit_mask;
          await pointer(label, "pointerdown");
          assert.equal((input.getState().input.cabin_mask ?? 0) & FLASH, 0);
          await hold();
          assert.ok(input.getState().input.cabin_mask & FLASH);
          assert.equal(input.getState().input.cabin_mask & 8192, 0);
          await act(async () => input.getState().setCabin({ fan: 3 }));
          assert.ok(input.getState().input.cabin_mask & FLASH);
          await act(async () =>
            input.getState().setHeadlightFlash("keyboard", true),
          );
          await pointer(label, "pointerup");
          assert.equal(
            input.getState().input.cockpit_mask,
            rotary,
            "hold release cannot also rotate lights",
          );
          assert.ok(input.getState().input.cabin_mask & FLASH);
          await act(async () =>
            input.getState().releaseInputSource("keyboard"),
          );
          assert.equal(input.getState().input.cabin_mask & FLASH, 0);
          await pointer(label, "pointerdown");
          await hold();
          await pointer(label, "pointercancel");
          assert.equal(input.getState().input.cabin_mask & FLASH, 0);
          await key(label, "keydown", " ");
          await hold();
          assert.ok(input.getState().input.cabin_mask & FLASH);
          await key(label, "keyup", " ");
          assert.equal(input.getState().input.cabin_mask & FLASH, 0);
          await pointer(label, "pointerdown");
          await hold();
          await act(async () => ui.setState({ overlay: "pause" }));
          assert.equal(input.getState().input.cabin_mask & FLASH, 0);
          await act(async () => ui.setState({ overlay: null }));
          await pointer(label, "pointerdown");
          await hold();
          await act(async () => root.render(null));
          assert.equal(input.getState().input.cabin_mask & FLASH, 0);
          assert.ok(reviseCabin(FLASH | 4 | 8192, { fan: 1 }) & FLASH);
          for (const ignition of [0, 1, 2]) {
            const pending = 4 | 4096 | 8192 | (ignition << 10) | FLASH;
            await act(async () => {
              input.getState().setInput({ cabin_mask: pending });
              input.getState().releaseControls();
            });
            assert.equal(input.getState().input.cabin_mask, pending & ~FLASH);
          }
          await render(ColumnStalks);
          await pointer(label, "pointerdown");
          await hold();
          await act(async () =>
            live({
              config: {
                ...telemetry.getState().data.config,
                cockpitVersion: 5,
              },
            }),
          );
          assert.equal(
            input.getState().input.cabin_mask & FLASH,
            0,
            "a capability downgrade releases the original hold owner",
          );
          await pointer(label, "pointerdown");
          assert.equal(
            [...timers.values()].some((v) => v.ms === 220),
            false,
          );
          await pointer(label, "pointerup");
        } finally {
          window.setTimeout = later;
          window.clearTimeout = clear;
        }
      },
    );
    await t.test(
      "controller A holds physical switches until release and disconnect cancels a held START",
      async () => {
        const { GameController } = await load("controls/GameController.ts"),
          { usePhysicalMenuPress } = await load(
            "controls/physicalMenuPress.ts",
          ),
          { IgnitionSwitch } = await load("ui/Cockpit/IgnitionSwitch.tsx"),
          { DriveAssists } = await load("ui/Cockpit/DriveAssists.tsx");
        const raf = globalThis.requestAnimationFrame,
          cancel = globalThis.cancelAnimationFrame,
          timeout = window.setTimeout,
          clear = window.clearTimeout,
          focus = document.hasFocus,
          getPads = navigator.getGamepads;
        let next = 0,
          connected = true;
        const frames = new Map(),
          timers = new Map(),
          pad = {
            index: 0,
            id: "physical-test-pad",
            connected: true,
            axes: [0, 0, 0, 0],
            buttons: Array.from({ length: 18 }, () => ({
              pressed: false,
              value: 0,
            })),
          };
        globalThis.requestAnimationFrame = (fn) => {
          frames.set(++next, fn);
          return next;
        };
        globalThis.cancelAnimationFrame = (id) => frames.delete(id);
        window.setTimeout = (fn, ms) => {
          timers.set(++next, { fn, ms });
          return next;
        };
        window.clearTimeout = (id) => timers.delete(id);
        document.hasFocus = () => true;
        navigator.getGamepads = () => (connected ? [pad] : []);
        const frame = async () =>
          act(async () => {
            const [id, fn] = frames.entries().next().value;
            frames.delete(id);
            fn();
          });
        const a = async (pressed) => {
          pad.buttons[0] = { pressed, value: Number(pressed) };
          await frame();
        };
        const advance = async (ms) =>
          act(async () => {
            const [id, timer] = [...timers].find(
              ([, timer]) => timer.ms === ms,
            );
            timers.delete(id);
            timer.fn();
          });
        function Rig() {
          const ref = useRef(null);
          usePhysicalMenuPress(ref);
          return h(
            "section",
            { ref },
            h(GameController),
            h(IgnitionSwitch),
            h(DriveAssists),
          );
        }
        try {
          await act(async () => {
            live({ engineOn: false, resourceMask: 0, cabinMask: 4 | 4096 });
            input.getState().setInput({ cabin_mask: undefined });
            ui.setState({ overlay: "cockpit" });
          });
          await render(Rig);
          await frame();
          await act(async () => by("Toggle ABS").focus());
          const before = input.getState().input.vehicleMask;
          await a(true);
          assert.equal(by("Toggle ABS").dataset.hudHeld, "true");
          assert.equal(input.getState().input.vehicleMask, before);
          await frame();
          assert.equal(
            by("Toggle ABS").dataset.hudHeld,
            "true",
            "the next pad poll cannot release the physical hold",
          );
          await a(false);
          assert.equal(input.getState().input.vehicleMask, before ^ 32);
          assert.equal(by("Toggle ABS").hasAttribute("data-hud-held"), false);
          await act(async () => by("Ignition key").focus());
          await a(true);
          await advance(250);
          await advance(300);
          await advance(300);
          assert.equal((input.getState().input.cabin_mask >>> 10) & 3, 3);
          assert.equal(timers.size, 0);
          await a(false);
          assert.equal((input.getState().input.cabin_mask >>> 10) & 3, 2);
          assert.equal(by("Ignition key").hasAttribute("data-hud-held"), false);
          await a(true);
          await advance(250);
          await advance(300);
          await advance(300);
          connected = false;
          await frame();
          assert.equal((input.getState().input.cabin_mask >>> 10) & 3, 2);
          assert.equal(timers.size, 0);
        } finally {
          await act(async () => root.render(null));
          globalThis.requestAnimationFrame = raf;
          globalThis.cancelAnimationFrame = cancel;
          window.setTimeout = timeout;
          window.clearTimeout = clear;
          document.hasFocus = focus;
          navigator.getGamepads = getPads;
          await act(async () => ui.setState({ overlay: null }));
        }
      },
    );
    await t.test(
      "ignition ring follows confirmed cranking; End starts only while held and returns to ON on release",
      async () => {
        const { IgnitionSwitch } = await load("ui/Cockpit/IgnitionSwitch.tsx");
        await act(async () =>
          live({ engineOn: false, resourceMask: 0, cabinMask: 4 | 4096 }),
        );
        await render(IgnitionSwitch);
        const label = "Ignition key",
          system = () => document.querySelector(".ignition-system");
        assert.equal(
          document.querySelector(".ignition-ring").tagName,
          "circle",
        );
        await key(label, "keydown", "End");
        assert.equal((input.getState().input.cabin_mask >>> 10) & 3, 3);
        assert.equal(
          system().dataset.cranking,
          "false",
          "a request cannot paint an acknowledgement",
        );
        await act(async () => live({ engineOn: false, resourceMask: 1 }));
        assert.equal(system().dataset.cranking, "true");
        await key(label, "keyup", "End");
        assert.equal((input.getState().input.cabin_mask >>> 10) & 3, 2);
        assert.equal(system().dataset.holding, "false");
        await act(async () => live({ engineOn: true, resourceMask: 0 }));
        assert.equal(system().dataset.engineState, "running");
        assert.equal(system().dataset.cranking, "false");
        await act(async () =>
          live({ signal: "stale", engineOn: false, resourceMask: 1 }),
        );
        assert.equal(system().dataset.cranking, "false");
      },
    );
  } finally {
    if (root) await act(async () => root.unmount());
    await server.close();
    dom.window.close();
    for (const [key, value] of old) {
      if (value) Object.defineProperty(globalThis, key, value);
      else delete globalThis[key];
    }
  }
});
