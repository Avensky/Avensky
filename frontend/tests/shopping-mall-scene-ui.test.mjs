import test from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { JSDOM } from "jsdom";
import { act, createElement } from "react";
import { createServer } from "vite";

test("scene selection lazily requests mall collision without blocking activated options", async () => {
  const dom = new JSDOM('<div id="root"></div>', {url:"http://localhost/",pretendToBeVisual:true});
  const requests = [];
  const globals = {
    window:dom.window, document:dom.window.document, navigator:dom.window.navigator,
    HTMLElement:dom.window.HTMLElement, Element:dom.window.Element, Event:dom.window.Event,
    CustomEvent:dom.window.CustomEvent, localStorage:dom.window.localStorage,
    requestAnimationFrame:dom.window.requestAnimationFrame.bind(dom.window),
    cancelAnimationFrame:dom.window.cancelAnimationFrame.bind(dom.window), IS_REACT_ACT_ENVIRONMENT:true,
    fetch:(url, {signal}) => new Promise((resolve, reject) => {
      const request = {url:String(url),aborted:false};
      requests.push(request);
      signal.addEventListener("abort", () => {
        request.aborted = true;
        reject(new DOMException("Aborted", "AbortError"));
      }, {once:true});
    }),
  };
  const previous = Object.fromEntries(Object.keys(globals).map(key => [key,Object.getOwnPropertyDescriptor(globalThis,key)]));
  for (const [key,value] of Object.entries(globals)) Object.defineProperty(globalThis,key,{value,configurable:true,writable:true});
  // This is a control-state test. No browser, canvas renderer or network is used.
  dom.window.HTMLCanvasElement.prototype.getContext = () => null;
  let vite, root, descriptor, activation;
  try {
    const {createRoot} = await import("react-dom/client");
    vite = await createServer({root:fileURLToPath(new URL("..",import.meta.url)),configFile:false,
      appType:"custom",logLevel:"error",server:{middlewareMode:true,hmr:false,ws:false},
      esbuild:{jsx:"automatic"},optimizeDeps:{noDiscovery:true}});
    const load = file => vite.ssrLoadModule("/src/worldBuilder/" + file);
    const {SceneKitPlacement} = await load("panels/SceneKitPlacement.tsx");
    const {shoppingMallDescriptor} = await load("models/shoppingMallCatalog.ts");
    const {emptyLayout} = await load("document/layoutDocument.ts");
    const {placeSceneKit} = await load("generation/sceneKits.ts");
    const {useLayoutStore} = await load("state/layoutStore.ts");
    descriptor = shoppingMallDescriptor;
    activation = descriptor.ready;
    descriptor.ready = false;
    const placed = placeSceneKit(emptyLayout("road_precision"),"shopping-mall",null,[0,0,0]);
    const base = placed.layout, copy = "group:" + placed.groupId;
    useLayoutStore.setState({doc:base,cursor:[0,0,0],placementYaw:0});
    root = createRoot(document.getElementById("root"));
    const render = () => act(async () => root.render(createElement(SceneKitPlacement,{base,parentId:null,enter:()=>{}})));
    const option = id => document.querySelector(`option[value="${id}"]`);
    const preview = () => [...document.querySelectorAll('[role="button"]')].find(button => button.textContent === "Preview on plan");
    const note = () => document.body.textContent.includes("Shopping mall is not ready to place yet.");
    const choose = id => act(async () => {
      const select = document.querySelector("select");
      select.value = id;
      select.dispatchEvent(new dom.window.Event("change",{bubbles:true}));
    });

    await render();
    assert.equal(option("shopping-mall").disabled,true);
    assert.equal(option(copy).disabled,true);
    assert.equal(requests.length,0);
    assert.equal(note(),false,"ordinary kits show no unrelated mall warning");
    assert.equal(preview().getAttribute("aria-disabled"),"false");

    descriptor.ready = true;
    await render();
    assert.equal(option("shopping-mall").disabled,false,"an activated mall can be selected before collision hydration");
    assert.equal(option(copy).disabled,false);
    assert.equal(requests.length,0,"activation alone does not load mall collision for a different kit");

    await choose("shopping-mall");
    assert.equal(requests.length,1);
    assert.ok(requests[0].url.endsWith(descriptor.collision.url));
    assert.equal(preview().getAttribute("aria-disabled"),"true");
    assert.equal(note(),true);

    await choose("fountain-park");
    assert.equal(requests[0].aborted,true,"leaving the mall releases its outstanding request");
    assert.equal(requests.length,1);
    assert.equal(note(),false);
    assert.equal(preview().getAttribute("aria-disabled"),"false");

    await choose(copy);
    assert.equal(requests.length,2,"copying a mall uses the same lazy readiness path");
    assert.equal(preview().getAttribute("aria-disabled"),"true");
    assert.equal(note(),true);
    await choose("fountain-park");
    assert.equal(requests[1].aborted,true);
    descriptor.ready = false;
    await render();
    assert.equal(option("shopping-mall").disabled,true);
    assert.equal(option(copy).disabled,true);
    assert.equal(note(),false);
  } finally {
    if (root) await act(async () => root.unmount());
    if (descriptor) descriptor.ready = activation;
    if (vite) await vite.close();
    dom.window.close();
    for (const [key,value] of Object.entries(previous)) {
      if (value) Object.defineProperty(globalThis,key,value);
      else delete globalThis[key];
    }
  }
});
