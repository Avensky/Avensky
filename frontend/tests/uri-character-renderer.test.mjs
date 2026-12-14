import assert from "node:assert/strict";
import test from "node:test";
import { createRoot, extend } from "@react-three/fiber";
import { JSDOM } from "jsdom";
import { act, createElement, StrictMode } from "react";
import * as THREE from "three";
import { createServer } from "vite";
import { uriCharacterFixture } from "./fixtures/uri-character.mjs";

test("Uri swaps his presentation after a complete load and isolates failed or incomplete releases", async () => {
  const dom = new JSDOM("<canvas></canvas>", { url: "http://localhost/", pretendToBeVisual: true });
  const { window } = dom;
  const errors = [], original = new Map();
  const globals = { window, document: window.document, localStorage: window.localStorage, IS_REACT_ACT_ENVIRONMENT: true,
    reportError: error => errors.push(error), requestAnimationFrame: window.requestAnimationFrame.bind(window),
    cancelAnimationFrame: window.cancelAnimationFrame.bind(window) };
  for (const [name, value] of Object.entries(globals)) {
    original.set(name, Object.getOwnPropertyDescriptor(globalThis, name));
    Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });
  }
  const fixture = uriCharacterFixture();
  let vite, renderer;
  try {
    vite = await createServer({ configFile: false, optimizeDeps: { noDiscovery: true, include: [] },
      server: { middlewareMode: true, hmr: false, ws: false }, appType: "custom", logLevel: "error",
      define: { __STAGING_ASSET_RELEASE__: "null" },
      plugins: [{ name: "uri-source-fixture", enforce: "pre",
        resolveId(id, importer) {
          if (id === "virtual:uri-assets" || (id === "../../assets/useAssetGLTF" && importer?.endsWith("/HubUriCharacter.tsx"))) return "\0uri-assets";
        },
        load(id) { if (id === "\0uri-assets") return `
          let entry; export const reads = [], clears = [];
          export const hold = () => { let resolve; const promise = new Promise(done => { resolve = done; }); entry = { promise, resolve }; };
          export const set = value => { const old = entry; entry = { value }; old?.resolve?.(); };
          export const fail = () => { entry = { error: new Error("Fixture Uri asset unavailable") }; };
          export const useAssetGLTF = url => { reads.push(url); if (entry.promise) throw entry.promise; if (entry.error) throw entry.error; return entry.value; };
          useAssetGLTF.clear = url => clears.push(url);
        `; },
      }],
    });
    const assets = await vite.ssrLoadModule("virtual:uri-assets");
    const { HubUriCharacter } = await vite.ssrLoadModule("/src/game/hub/HubUriCharacter.tsx");
    const canvas = document.querySelector("canvas"); extend(THREE); renderer = createRoot(canvas);
    await renderer.configure({ frameloop: "never", size: { width: 812, height: 375, top: 0, left: 0 },
      gl: { domElement: canvas, render() {}, setSize() {}, setPixelRatio() {}, getPixelRatio: () => 1 } });
    let store;
    const render = children => act(async () => { store = renderer.render(createElement(StrictMode, null, children)); });
    const fallback = createElement("group", { name: "original-uri" });
    const uri = () => createElement(HubUriCharacter, { position: [3, 2, -4], yaw: 90, fallback });
    const find = name => store.getState().scene.getObjectByName(name);
    assets.hold(); await render(uri());
    assert.ok(find("original-uri")); assert.equal(find("uri-dorian-v1"), undefined);
    await act(async () => assets.set(fixture));
    assert.equal(find("original-uri"), undefined); assert.ok(find("uri-dorian-v1"));
    assert.deepEqual(find("hub-avatar-uri").position.toArray(), [3, 2, -4]);
    assert.equal(find("hub-avatar-uri").rotation.y, Math.PI / 2);
    assert.equal(find("uri-dorian-v1").userData.hubActorId, "uri");
    const skeleton = find("UriBody").skeleton;
    let cleanups = 0; const dispose = skeleton.dispose.bind(skeleton);
    skeleton.dispose = () => { ++cleanups; dispose(); };
    await render(null); assert.equal(cleanups, 1, "StrictMode keeps one committed model and releases it once");

    assets.fail(); await render(uri());
    assert.ok(find("original-uri")); assert.equal(find("uri-dorian-v1"), undefined);
    const failedReads = assets.reads.length;
    await render(uri()); await render(uri());
    assert.equal(assets.reads.length, failedReads, "a failed model does not create an automatic retry loop");
    await render(null); assert.ok(assets.clears.length > 0);

    assets.set({ scene: fixture.scene, animations: fixture.animations.slice(0, 1) }); await render(uri());
    assert.ok(find("original-uri")); assert.equal(find("uri-dorian-v1"), undefined, "an incomplete animation export cannot display its rest pose");
    await render(null);
    assets.set(fixture); await render(uri());
    assert.ok(find("uri-dorian-v1")); assert.equal(find("original-uri"), undefined, "a later entry can recover from a repaired asset");
    assert.ok(errors.some(error => error.message.includes("unavailable")));
    assert.ok(errors.some(error => error.message.includes("UriTalk")));
    await render(null);
  } finally {
    if (renderer) await act(async () => renderer.unmount());
    if (vite) await vite.close();
    fixture.dispose(); window.close();
    for (const [name, descriptor] of original) {
      if (descriptor) Object.defineProperty(globalThis, name, descriptor); else delete globalThis[name];
    }
  }
});
