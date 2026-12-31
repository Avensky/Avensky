import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { JSDOM } from "jsdom";
import { act, createElement } from "react";
import { createServer } from "vite";

async function installedRelease() {
  const descriptor = JSON.parse(await readFile(new URL("../../avenlab-server/src/assets/models/shopping-mall.json", import.meta.url), "utf8"));
  const asset = descriptor.assets[0];
  return { id: "local-mall-review", paths: Object.fromEntries(
    [descriptor.collision, ...asset.chunks, ...asset.textures].map(object => [object.url, true]),
  ) };
}

async function withMallScene(release, run) {
  const dom = new JSDOM('<div id="root"></div>', {url:"http://localhost/",pretendToBeVisual:true});
  const requests = [];
  const globals = {
    window:dom.window, document:dom.window.document, navigator:dom.window.navigator,
    HTMLElement:dom.window.HTMLElement, Element:dom.window.Element, Event:dom.window.Event,
    CustomEvent:dom.window.CustomEvent, localStorage:dom.window.localStorage,
    requestAnimationFrame:dom.window.requestAnimationFrame.bind(dom.window),
    cancelAnimationFrame:dom.window.cancelAnimationFrame.bind(dom.window), IS_REACT_ACT_ENVIRONMENT:true,
    __STAGING_ASSET_RELEASE__:release,
    fetch:(url, {signal, credentials}) => new Promise((resolve, reject) => {
      const request = {url:String(url),credentials,aborted:false};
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
    const {shoppingMallDescriptor, usesShoppingMall} = await load("models/shoppingMallCatalog.ts");
    const {shoppingMallAvailable, shoppingMallDeliveryAvailable, useShoppingMallReady} = await load("models/shoppingMallArt.ts");
    const {emptyLayout} = await load("document/layoutDocument.ts");
    const {placeSceneKit} = await load("generation/sceneKits.ts");
    const {useLayoutStore} = await load("state/layoutStore.ts");
    const {useBuilderStore} = await load("state/builderStore.ts");
    const {applyEditorDraft} = await vite.ssrLoadModule("/src/game/alpha/applyEditorDraft.ts");
    descriptor = shoppingMallDescriptor;
    activation = descriptor.ready;
    descriptor.ready = true;
    const placed = placeSceneKit(emptyLayout("road_precision"),"shopping-mall",null,[0,0,0]);
    const base = placed.layout, copy = "group:" + placed.groupId;
    useLayoutStore.setState({doc:base,cursor:[0,0,0],placementYaw:0});
    useBuilderStore.setState({doc:{map_id:base.map_id}});
    let imported = false;
    function ImportedDraftReadiness() {
      const ready = useShoppingMallReady(usesShoppingMall(base.objects));
      return createElement("output", {"data-imported-mall-ready":true}, String(ready));
    }
    root = createRoot(document.getElementById("root"));
    const render = () => act(async () => root.render(createElement("div", {},
      createElement(SceneKitPlacement,{base,parentId:null,enter:()=>{}}),
      imported && createElement(ImportedDraftReadiness),
    )));
    const option = id => document.querySelector(`option[value="${id}"]`);
    const preview = () => [...document.querySelectorAll('[role="button"]')].find(button => button.textContent === "Preview on plan");
    const note = () => document.body.textContent.includes("Shopping mall is not ready to place yet.");
    const choose = id => act(async () => {
      const select = document.querySelector("select");
      select.value = id;
      select.dispatchEvent(new dom.window.Event("change",{bubbles:true}));
    });
    const importDraft = async () => { imported = true; await render(); };
    await run({descriptor,requests,copy,render,option,preview,note,choose,importDraft,
      shoppingMallAvailable,shoppingMallDeliveryAvailable,applyEditorDraft});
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
}

async function assertUnavailable(scene) {
  const {copy,render,option,preview,choose,requests,importDraft,
    shoppingMallAvailable,shoppingMallDeliveryAvailable,applyEditorDraft} = scene;
  await render();
  assert.equal(shoppingMallDeliveryAvailable(),false);
  assert.equal(option("shopping-mall").disabled,true);
  assert.equal(option(copy).disabled,true);
  assert.equal(requests.length,0);
  assert.equal(preview().getAttribute("aria-disabled"),"false","ordinary kits remain usable");

  // Programmatic selection and restored drafts must obey the same delivery gate
  // even if they bypass the disabled scene option.
  await choose("shopping-mall");
  assert.equal(preview().getAttribute("aria-disabled"),"true");
  await choose(copy);
  assert.equal(preview().getAttribute("aria-disabled"),"true");
  await importDraft();
  assert.equal(document.querySelector("[data-imported-mall-ready]").textContent,"false");
  assert.equal(shoppingMallAvailable(),false);
  await assert.rejects(applyEditorDraft(), /mall.*not ready/i);
  assert.equal(requests.length,0,"unavailable kits, copies and imported drafts never start a fetch/retry cycle");
  await choose("fountain-park");
}

test("activation without a configured release cannot expose or fetch a mall, copy or imported draft", async () => {
  await withMallScene(null, assertUnavailable);
});

test("an incomplete installed release disables mall delivery for any missing dependency", async () => {
  const release = await installedRelease();
  await withMallScene(release, async scene => {
    const {descriptor} = scene;
    for (const object of [descriptor.collision, descriptor.assets[0].chunks[0], descriptor.assets[0].textures[0]]) {
      delete release.paths[object.url];
      await assertUnavailable(scene);
      release.paths[object.url] = true;
    }
  });
});

test("an explicitly configured complete review catalog preserves lazy mall selection and cancellation", async () => {
  const release = await installedRelease();
  await withMallScene(release, async scene => {
    const {descriptor,requests,copy,render,option,preview,note,choose,shoppingMallDeliveryAvailable} = scene;
    descriptor.ready = false;
    await render();
    assert.equal(shoppingMallDeliveryAvailable(),false);
    assert.equal(option("shopping-mall").disabled,true);
    assert.equal(option(copy).disabled,true);
    assert.equal(requests.length,0);
    assert.equal(note(),false,"ordinary kits show no unrelated mall warning");
    assert.equal(preview().getAttribute("aria-disabled"),"false");

    descriptor.ready = true;
    await render();
    assert.equal(shoppingMallDeliveryAvailable(),true);
    assert.equal(option("shopping-mall").disabled,false,"delivered art can be selected before collision hydration");
    assert.equal(option(copy).disabled,false);
    assert.equal(requests.length,0,"activation alone does not load mall collision for a different kit");

    await choose("shopping-mall");
    assert.equal(requests.length,1);
    assert.equal(requests[0].url,"/__staging-assets/"+release.id+descriptor.collision.url);
    assert.equal(requests[0].credentials,"same-origin");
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
  });
});
