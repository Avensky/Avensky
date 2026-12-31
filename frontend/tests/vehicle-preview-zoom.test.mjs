import test from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import { act, createElement } from "react";
import { createServer } from "vite";

test("vertical vehicle zoom shares one level, exposes progress and keeps focus at both limits", async () => {
  const { window } = new JSDOM("<main></main>", {pretendToBeVisual:true});
  const { document } = window;
  const old = new Map();
  let vite, root;
  try {
    for (const [key,value] of Object.entries({window, document, IS_REACT_ACT_ENVIRONMENT:true})) {
      old.set(key,Object.getOwnPropertyDescriptor(globalThis,key));
      Object.defineProperty(globalThis,key,{configurable:true, writable:true, value});
    }
    const {createRoot} = await import("react-dom/client");
    vite = await createServer({configFile:false, appType:"custom", logLevel:"error",
      optimizeDeps:{noDiscovery:true,include:[]}, server:{middlewareMode:true,hmr:false,ws:false,watch:null}});
    const load = path => vite.ssrLoadModule("/src/game/preview/"+path);
    const {PreviewZoom} = await load("PreviewZoom.tsx");
    const {PREVIEW_ZOOM_LEVELS:levels, usePreviewZoom} = await load("previewZoomStore.ts");
    const {useGarageDrive} = await load("garageDriveStore.ts");
    root = createRoot(document.querySelector("main"));
    await act(async()=>root.render(createElement(PreviewZoom,{vertical:true,visibilityToggle:true})));
    const rail = document.querySelector('[data-vehicle-zone="zoom"]');
    assert.equal(rail.dataset.controllerColumns,"1");
    const controls = [...rail.children];
    assert.deepEqual(controls.map(el=>el.getAttribute("aria-label")),
      ["Zoom vehicle in","Zoom vehicle","Zoom vehicle out","Reset vehicle zoom","Hide interface"]);
    const [plus,slider,minus,reset,hide] = controls;
    const press = button => act(async()=>{button.focus();button.click();});
    const check = level => {
      const percent = Math.round(levels[level]*100)+"%";
      assert.equal(usePreviewZoom.getState().level,level);
      assert.equal(slider.valueAsNumber,level);
      assert.equal(slider.getAttribute("aria-valuetext"),percent);
      assert.equal(reset.textContent,percent);
      assert.equal(plus.disabled,level===levels.length-1);
      assert.equal(minus.disabled,level===0);
      assert.equal(reset.disabled,level===0);
      assert.equal(parseFloat(slider.style.getPropertyValue("--zoom-progress")),level/(levels.length-1)*100);
    };
    assert.equal(slider.getAttribute("aria-orientation"),"vertical");
    check(0);
    await press(plus);
    check(1);
    await press(minus);
    check(0);
    assert.ok(document.activeElement===slider);
    await act(async()=>{
      slider.stepUp(2);
      slider.dispatchEvent(new window.Event("input",{bubbles:true}));
    });
    check(2);
    await act(async()=>usePreviewZoom.setState({level:levels.length-2}));
    await press(plus);
    check(levels.length-1);
    assert.ok(document.activeElement===slider);
    await press(hide);
    assert.equal(useGarageDrive.getState().panelsHidden,true);
    check(levels.length-1);
    await press(hide);
    await press(reset);
    check(0);
    assert.ok(document.activeElement===slider);
  } finally {
    if(root) await act(async()=>root.unmount());
    await vite?.close();
    window.close();
    for(const [key,descriptor] of old) {
      if(descriptor) Object.defineProperty(globalThis,key,descriptor);
      else delete globalThis[key];
    }
  }
});
