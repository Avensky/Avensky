import assert from "node:assert/strict";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { JSDOM } from "jsdom";
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { createServer } from "vite";
import { DoubleSide, MeshStandardMaterial, Raycaster, Scene, Vector3 } from "three";
import seats from "../../avenlab-server/src/world/palmBenches.json" with { type: "json" };
import { benchDesigns, setback } from "../src/worldBuilder/props/parkBench.ts";
import { bayColors } from "../src/world/bayColors.ts";
import { mountBenchPreview } from "../src/game/qa/palmBenchPreview.ts";
import { palmVistas } from "../src/game/qa/palmVistas.ts";

test("the local station supports both heroes on each design and releases its geometry", () => {
  const scene = new Scene();
  const materials = Array.from({ length: 6 + bayColors.length }, () => new MeshStandardMaterial({ side: DoubleSide }));
  const release = mountBenchPreview(scene, materials);
  const owned = new Set(scene.children.map(mesh => mesh.geometry));
  for (const geometry of owned) geometry.addEventListener("dispose", () => owned.delete(geometry));
  try {
    scene.updateMatrixWorld();
    for (const { key } of benchDesigns) {
      const slots = seats.filter(s => s.id.startsWith("palm-" + key + "-1-"));
      assert.ok(slots.length >= 2);
      for (const { id, feet: [x, y, z], yaw, height } of [slots[0], slots.at(-1)]) {
        const d = setback + .015;
        const ray = new Raycaster(new Vector3(x - Math.sin(yaw)*d, y + .7, z - Math.cos(yaw)*d),
          new Vector3(0, -1, 0), 0, .7);
        const [hit] = ray.intersectObjects(scene.children);
        assert.ok(hit && Math.abs(hit.point.y - y - height) < .002, id);
      }
    }
  } finally {
    release();
    for (const material of materials) material.dispose();
  }
  assert.equal(owned.size, 0);
  assert.equal(scene.children.length, 0);
});

test("Strand and Palm previews coexist with a busy player session and survive a rejected road camera", async t => {
  const dom = new JSDOM('<div id="root"></div>', {
    url: "https://staging.avensky.com/?ib-loop-check#strand-north",
  });
  const { window } = dom;
  const { document, location, sessionStorage } = window;
  const connections = [];
  class BusySocket extends window.EventTarget {
    static CONNECTING = 0;
    static OPEN = 1;
    readyState = BusySocket.CONNECTING;
    constructor(...args) {
      super();
      connections.push(args);
      queueMicrotask(() => {
        this.readyState = 3;
        this.dispatchEvent(new window.CloseEvent("close", { code: 4002 }));
      });
    }
  }
  const previous = new Map();
  for (const [key, value] of Object.entries({ window, document, location, sessionStorage,
    WebSocket: BusySocket, IS_REACT_ACT_ENVIRONMENT: true })) {
    previous.set(key, Object.getOwnPropertyDescriptor(globalThis, key));
    Object.defineProperty(globalThis, key, { value, configurable: true, writable: true });
  }
  let vite, root;
  t.after(async () => {
    if (root) await act(async () => root.unmount());
    await vite?.close();
    window.close();
    for (const [key, descriptor] of previous) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else delete globalThis[key];
    }
  });

  // Exercise the real camera controls, lazy import and room inspection. Only
  // replace the WebGL scene and its private assets with a receipt indicator.
  vite = await createServer({
    root: fileURLToPath(new URL("..", import.meta.url)), configFile: false, appType: "custom",
    server: { middlewareMode: true, hmr: false, ws: false, watch: null },
    esbuild: { jsx: "automatic" }, optimizeDeps: { noDiscovery: true },
    plugins: [{ name: "bench-receipt", enforce: "pre", load(id) {
      if (id.endsWith("/game/qa/PalmSignalCheck.tsx"))
        return 'export default function Signals() { return <output data-signals="local"/>; }';
      if (id.endsWith("/game/qa/PalmBenchCheck.tsx"))
        return 'export default function Bench({receipt}) { return <output data-bench={receipt === null ? "local" : "installed"} />; }';
    } }],
  });
  const { default: StagingLapCheck } = await vite.ssrLoadModule("/src/game/qa/StagingLapCheck.tsx");
  await vite.ssrLoadModule("/src/game/qa/PalmBenchCheck.tsx");
  await vite.ssrLoadModule("/src/game/qa/PalmSignalCheck.tsx");
  await vite.ssrLoadModule("/src/game/qa/StrandNorthCheck.tsx");
  await vite.ssrLoadModule("/src/game/qa/CoronadoIslandCheck.tsx");
  await vite.ssrLoadModule("/src/game/qa/CoronadoStreetsCheck.tsx");
  root = createRoot(document.getElementById("root"));
  await act(async () => root.render(createElement(StagingLapCheck)));
  await act(async () => new Promise(resolve => window.setTimeout(resolve, 0)));
  const strand = () => document.querySelector('[data-strand="local"]');
  assert.ok(strand());
  const nextStop = () => strand().querySelector('button[aria-label="Next stop"]');
  assert.match(strand().querySelector(".strand-geography").textContent,/Pacific Ocean.*San Diego Bay.*Coronado Bridge/);
  await act(async()=>nextStop().click());
  assert.equal(strand().querySelector("h2").textContent,"Rainbow Drive");
  await act(async()=>nextStop().click());
  assert.equal(strand().querySelector("h2").textContent,"Silver Strand Boulevard");
  for(let i=0;i<3;i++)await act(async()=>nextStop().click());
  assert.equal(nextStop().disabled,true);
  assert.equal(strand().querySelector("h2").textContent,"Orange Avenue");
  const inspect = () => act(async()=>strand().querySelector("header button").click());
  const nextJunction = () => act(async()=>strand().querySelector('[aria-label="Next junction"]').click());
  const approach = label => strand().querySelector(`.strand-lanes>button[aria-label^="${label},"]`);
  await inspect();
  await nextJunction();
  assert.equal(strand().querySelector("h2").textContent,"Old Palm at 7th");
  assert.equal(approach("7th SB").querySelectorAll("svg").length,2);
  await nextJunction();
  assert.equal(strand().querySelector("h2").textContent,"SR 75 at 7th");
  assert.equal(approach("7th NB").querySelectorAll("svg").length,2);
  assert.equal(strand().querySelectorAll(".strand-diagram svg>polygon").length,2);
  for (const dir of ["NB","SB"]) {
    assert.ok(approach("7th "+dir));
    assert.equal(approach("SR 75 "+dir).querySelectorAll("svg").length,4);
  }
  const nb=approach("SR 75 NB"),sb=approach("SR 75 SB");
  assert.match(nb.getAttribute("aria-label"),/4 lanes, through, through, through, right turn only\. No left turns or U-turns/);
  assert.equal(nb.getAttribute("aria-pressed"),"true");
  assert.match(strand().querySelector(".strand-lanes p").textContent,/No left turns or U-turns/);
  await act(async()=>sb.click());
  assert.match(sb.getAttribute("aria-label"),/4 lanes, through, through, through, exit right/);
  assert.match(strand().querySelector(".strand-lanes p").textContent,/right exit/);
  await nextJunction();
  assert.equal(strand().querySelectorAll(".strand-diagram svg>polygon").length,2);
  assert.match(approach("SR 75 NB").getAttribute("aria-label"),/4 lanes, left, through, through, right/);
  await inspect();
  assert.equal(strand().querySelector("h2").textContent,"Orange Avenue");
  assert.deepEqual(connections, [], "a direct Strand link must leave the active player alone");
  assert.equal(sessionStorage.length, 0);
  await act(async () => {
    strand().querySelector('a[href="#coronado-island"]').click();
    await new Promise(resolve => window.setTimeout(resolve, 10));
  });
  const island = () => document.querySelector('[data-coronado="local"]');
  const stopName = () => island().querySelector("h2").textContent;
  const press = async label => {
    const button = [...island().querySelectorAll("button")].find(b =>
      b.getAttribute("aria-label") === label || b.textContent === label);
    assert.ok(button && !button.disabled, label);
    await act(async () => button.click());
  };
  assert.equal(stopName(),"Orange & Avenida del Sol");
  await press("Next stop");
  assert.equal(stopName(),"Orange & Pomona Avenue");
  assert.ok(island().querySelector(".ci-heading"));
  assert.equal(island().querySelector(".ci-zoom").getAttribute("aria-pressed"),"true");
  for (let i=0; i<11; i++) await press("Next stop");
  assert.equal(stopName(),"Orange & 4th Street");
  assert.match(island().querySelector(".ci-stop").textContent,/eastbound 4th/);
  assert.ok(island().querySelector(".ci-control"));
  await press("From the bridge");
  assert.equal(stopName(),"Coronado Bridge landing");
  for (let i=0; i<10; i++) await press("Next stop");
  assert.equal(stopName(),"Orange & 3rd Street");
  assert.match(island().querySelector(".ci-stop").textContent,/westbound 3rd/);
  await press("Coastline");
  assert.equal(stopName(),"Beach at the Del");
  assert.ok(island().querySelector(".ci-shore-outline"));
  await press("Next stop");
  assert.equal(stopName(),"Central Beach");
  await press("Hotel del");
  const feature = stopName();
  assert.ok(island().querySelector(".ci-elevation svg"));
  await press("Next stop");
  assert.notEqual(stopName(),feature);
  await press("Intersections");
  assert.equal(stopName(),"Orange & 3rd Street");
  assert.deepEqual(connections, [], "island review and hotel must leave the game socket alone");
  await act(async () => {
    island().querySelector('a[href="#coronado-streets"]').click();
    await new Promise(resolve => window.setTimeout(resolve,10));
  });
  const survey=document.querySelector('[aria-label="Coronado street review"]');
  assert.ok(survey);
  const surveyButton=name=>[...survey.querySelectorAll("button")].find(b=>b.textContent===name);
  await act(async()=>surveyButton("7th").click());
  assert.match(survey.textContent,/Through \/ Through \/ Through \/ Right/);
  await act(async()=>surveyButton("Cays").click());
  assert.match(survey.textContent,/Northbound handoff/);
  assert.ok(survey.querySelector('svg image[href]'),"the review carries a local aerial image");
  const bayLane=surveyButton("Bay-side lane");
  await act(async()=>bayLane.click());
  assert.equal(bayLane.getAttribute("aria-pressed"),"true");
  await act(async()=>surveyButton("Inspect the other end").click());
  assert.deepEqual(connections,[],"the full street survey must leave active player sessions alone");
  assert.equal(sessionStorage.length,0);
  window.history.replaceState(null,"","#palm-benches");
  await act(async () => root.render(createElement(StagingLapCheck,{key:"bench"})));
  await act(async () => new Promise(resolve => window.setTimeout(resolve, 0)));
  assert.equal(strand(),null);
  const local = () => document.querySelector('[data-bench="local"]');
  const cameras = document.querySelector('[aria-label="Palm Avenue cameras"]');
  const click = label => act(async () => {
    const button = [...cameras.querySelectorAll("button")].find(node => node.textContent === label);
    assert.ok(button && !button.disabled, label);
    button.click();
  });
  const busy = () => assert.match(cameras.querySelector('[role="alert"]')?.textContent ?? "", /another game tab/i);
  const ordinary = ["wss://staging.avensky.com/ws/"];
  assert.deepEqual(connections, [], "a bench link must never compete for the active player");
  const original = local();
  assert.ok(original);

  await click("Load surroundings from Free Drive");
  busy();
  assert.equal(local(), original, "a rejected room inspection must leave the scene mounted");
  assert.deepEqual(connections, [ordinary]);
  await click("Retry camera");
  busy();
  assert.equal(local(), original);
  assert.deepEqual(connections, [ordinary, ordinary], "exactly one retry without takeover");

  await click(palmVistas.east.title);
  assert.equal(local(), null);
  busy();
  assert.deepEqual(connections, [ordinary, ordinary, ordinary], "the road camera requires a real inspection");

  await click(palmVistas.benches.title);
  assert.ok(local());
  assert.equal(cameras.querySelector('[role="alert"]'), null);
  assert.equal(connections.length, 3, "return to seating without reconnecting");
  await act(async () => {
    cameras.querySelector('a[href="#strand-north"]').click();
    await new Promise(resolve => window.setTimeout(resolve, 10));
  });
  assert.ok(strand());
  assert.equal(connections.length, 3, "the Strand preview must never retry a rejected room");
  assert.equal(sessionStorage.length, 0);
  for(const hash of ["#palm-signals","#palm-saturn-west", "#palm-saturn-east", "#palm-saturn-north", "#palm-saturn-south", "#palm-16th-saturn", "#palm-early-lefts"]) {
    await act(async () => {
      location.hash = hash;
      await new Promise(resolve => window.setTimeout(resolve, 5));
    });
    assert.ok(document.querySelector('[data-signals="local"]'));
    assert.equal(connections.length, 3, hash+" must not request a player connection");
  }
});
