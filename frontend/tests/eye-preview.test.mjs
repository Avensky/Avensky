import assert from "node:assert/strict";
import test from "node:test";
import { JSDOM } from "jsdom";
import { act, createElement as h } from "react";
import { createServer } from "vite";

async function previews(run) {
  const dom = new JSDOM('<main id="root"></main>', { url: "http://localhost/", pretendToBeVisual: true });
  const previous = new Map();
  for (const [key, value] of Object.entries({ window: dom.window, document: dom.window.document,
    navigator: dom.window.navigator, HTMLElement: dom.window.HTMLElement, Event: dom.window.Event,
    IS_REACT_ACT_ENVIRONMENT: true })) {
    previous.set(key, Object.getOwnPropertyDescriptor(globalThis, key));
    Object.defineProperty(globalThis, key, { value, configurable: true, writable: true });
  }
  let vite, root;
  try {
    vite = await createServer({ appType: "custom", logLevel: "error", define: { __STAGING_ASSET_RELEASE__: "null" },
      optimizeDeps: { noDiscovery: true, include: [] }, server: { middlewareMode: true, hmr: false, ws: false } });
    const { createRoot } = await import("react-dom/client");
    root = createRoot(document.getElementById("root"));
    const render = element => act(async () => root.render(element));
    await run({ dom, vite, render });
  } finally {
    if (root) await act(async () => root.unmount());
    await vite?.close();
    dom.window.close();
    for (const [key, descriptor] of previous) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else delete globalThis[key];
    }
  }
}

test("authored eye previews expose image failures and recover when another original texture is selected", async () => {
  await previews(async ({ vite, render }) => {
    const { AuthoredEyePreview } = await vite.ssrLoadModule("/src/game/characters/AuthoredEyePreview.tsx");
    await render(h(AuthoredEyePreview, { id: "dorian-eye-02" }));
    let tile = document.querySelector("[data-eye-texture]");
    assert.equal(tile.dataset.eyePreviewState, "loading");
    assert.equal(tile.querySelector(".authored-eye-disc").style.background, "", "a flat color cannot impersonate the original texture");
    assert.match(tile.getAttribute("aria-label"), /original texture/);
    await act(async () => tile.querySelector("img").dispatchEvent(new Event("error")));
    assert.equal(tile.dataset.eyePreviewState, "unavailable");
    assert.match(tile.textContent, /Preview unavailable/);
    assert.match(tile.getAttribute("aria-label"), /preview unavailable/);

    await render(h(AuthoredEyePreview, { id: "dorian-eye-14", wardrobe: true }));
    tile = document.querySelector("[data-eye-texture]");
    assert.equal(tile.dataset.eyePreviewState, "loading", "changing textures resets the failed image state");
    assert.ok(tile.classList.contains("wardrobe-feature-preview"));
    assert.match(tile.querySelector("img").getAttribute("src"), /dorian-eye-14\.v1\.webp$/);
    await act(async () => tile.querySelector("img").dispatchEvent(new Event("load")));
    assert.equal(tile.dataset.eyePreviewState, "loaded");
    assert.equal(tile.querySelector(".authored-eye-status"), null);
  });
});

test("shared body cards use actual native Rook detail and keep female previews unchanged", async () => {
  await previews(async ({ vite, render }) => {
    const { BodyFeaturePreview } = await vite.ssrLoadModule("/src/game/characters/BodyFeaturePreview.tsx");
    const { publishNativeIrisImage } = await vite.ssrLoadModule("/src/game/characters/nativeEyePreviewStore.ts");
    const { tintNativeIrisPixels } = await vite.ssrLoadModule("/src/game/characters/irisPigment.ts");
    let captures = 0, draws, stored;
    const source = new Uint8ClampedArray(128 * 128 * 4);
    for (let i = 0; i < source.length; i += 4) source.set([104, 66, 43, 255], i);
    source.set([0, 0, 0, 255], 0); source.set([255, 255, 255, 255], 4);
    const context = { drawImage(...args) { captures++; draws = args; }, getImageData() { return { width: 128, height: 128, data: source }; },
      createImageData(width, height) { return { data: new Uint8ClampedArray(width * height * 4) }; },
      putImageData(image) { stored = image.data.slice(); } };
    const originalCreate = document.createElement.bind(document);
    document.createElement = (tag, options) => {
      const element = originalCreate(tag, options);
      if (tag === "canvas") { element.getContext = () => context; element.toDataURL = () => "data:image/png;base64," + Buffer.from(stored).toString("base64"); }
      return element;
    };
    await render(h(BodyFeaturePreview, { feature: "eyes", channel: "eye_color", option: "original", characterId: "jules-okafor" }));
    let tile = document.querySelector("[data-native-eye]");
    assert.ok(tile); assert.equal(tile.querySelector("img"), null);
    assert.match(tile.textContent, /Original detail/);
    const image = { width: 1024, height: 1024 };
    await act(async () => {
      publishNativeIrisImage(image);
      await new Promise(resolve => setTimeout(resolve, 10));
    });
    tile = document.querySelector("[data-native-eye]");
    assert.equal(tile.dataset.eyePreviewState, "loaded");
    assert.equal(captures, 1);
    assert.deepEqual(draws.slice(1), [1024 * .297, 1024 * .297, 1024 * .406, 1024 * .406, 0, 0, 128, 128]);
    assert.deepEqual(new Uint8ClampedArray(Buffer.from(tile.querySelector("img").src.split(",")[1], "base64")), source);
    await render(h(BodyFeaturePreview, { feature: "eyes", channel: "eye_color", option: "blue", tint: "#4c8db8", characterId: "jules-okafor" }));
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 10)); });
    tile = document.querySelector("[data-native-eye]");
    assert.equal(tile.dataset.eyePreviewState, "loaded");
    assert.deepEqual(new Uint8ClampedArray(Buffer.from(tile.querySelector("img").src.split(",")[1], "base64")), tintNativeIrisPixels(source, "#4c8db8"));
    publishNativeIrisImage({ width: 2048, height: 2048 });
    assert.equal(captures, 1, "actor reuse does not allocate another canvas or capture a changed variant");
    await render(h(BodyFeaturePreview, { feature: "eyes", channel: "eye_color", option: "dorian-eye-02", characterId: "jules-okafor" }));
    assert.equal(document.querySelector("[data-native-eye]"), null);
    assert.ok(document.querySelector('[data-eye-texture="dorian-eye-02"]'));
    await render(h(BodyFeaturePreview, { feature: "eyes", channel: "eye_color", option: "blue", tint: "#4c8db8", characterId: "mara-vega" }));
    assert.equal(document.querySelector("[data-native-eye]"), null);
    assert.ok(document.querySelector('svg[data-body-preview="eyes"]'));
    document.createElement = originalCreate;
  });
});

test("a decoded eye failure remains explicit even when its preview image loaded, and a retry clears it", async () => {
  await previews(async ({ vite, render }) => {
    const { AuthoredEyePreview } = await vite.ssrLoadModule("/src/game/characters/AuthoredEyePreview.tsx");
    const { authoredEye } = await vite.ssrLoadModule("/src/game/characters/authoredEyes.ts");
    const { beginAuthoredEyeLoad } = await vite.ssrLoadModule("/src/game/characters/authoredEyeStatus.ts");
    await render(h(AuthoredEyePreview, { id: "dorian-eye-18" }));
    const tile = document.querySelector("[data-eye-texture]");
    await act(async () => tile.querySelector("img").dispatchEvent(new Event("load")));
    assert.equal(tile.dataset.eyePreviewState, "loaded");
    await act(async () => beginAuthoredEyeLoad(authoredEye("dorian-eye-18").url)("unavailable"));
    assert.equal(tile.dataset.eyePreviewState, "unavailable");
    assert.match(tile.textContent, /Eye texture unavailable/);
    assert.match(tile.getAttribute("aria-label"), /eye texture unavailable/);
    assert.match(tile.getAttribute("aria-label"), /Select another eye option, then return to retry/);
    assert.equal(tile.getAttribute("role"), "status");
    assert.equal(tile.getAttribute("aria-live"), "polite");
    assert.equal(tile.querySelector(".authored-eye-status").getAttribute("aria-hidden"), null);
    await act(async () => tile.querySelector("img").dispatchEvent(new Event("load")));
    assert.equal(tile.dataset.eyePreviewState, "unavailable", "the DOM image cannot conceal an actual decoder failure");
    await act(async () => beginAuthoredEyeLoad(authoredEye("dorian-eye-18").url)("loaded"));
    assert.equal(tile.dataset.eyePreviewState, "loaded");
    assert.equal(tile.querySelector(".authored-eye-status"), null);
    assert.equal(tile.getAttribute("role"), "img");
    assert.equal(tile.getAttribute("aria-live"), null);
  });
});
