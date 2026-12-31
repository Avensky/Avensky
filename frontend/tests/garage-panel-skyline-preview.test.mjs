import assert from "node:assert/strict";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { createRoot, extend } from "@react-three/fiber";
import { JSDOM } from "jsdom";
import { act, createElement as h } from "react";
import * as THREE from "three";
import { createServer } from "vite";

test("a rebuilt R34 keeps its factory paint after leaving a stripe preview", async () => {
  const dom = new JSDOM("<canvas></canvas>", {url:"http://localhost/"});
  const original = new Map();
  for (const [key, value] of Object.entries({
    window:dom.window, document:dom.window.document, localStorage:dom.window.localStorage,
    IS_REACT_ACT_ENVIRONMENT:true, requestAnimationFrame:()=>1, cancelAnimationFrame:()=>{},
  })) {
    original.set(key, Object.getOwnPropertyDescriptor(globalThis, key));
    Object.defineProperty(globalThis, key, {value, configurable:true, writable:true});
  }
  let vite, renderer;
  try {
    vite = await createServer({
      root:fileURLToPath(new URL("..",import.meta.url)), configFile:false, appType:"custom", logLevel:"error",
      optimizeDeps:{noDiscovery:true}, esbuild:{jsx:"automatic"},
      server:{middlewareMode:true, hmr:false, ws:false, watch:null},
      plugins:[{
        name:"r34-paint-fixture", enforce:"pre",
        resolveId(id, from) {
          if (id === "../../assets/useAssetGLTF" && from?.endsWith("/VehiclePreviewModel.tsx")) return "\0r34-body";
        },
        load(id) {
          if (id === "\0r34-body") return `
            import {BoxGeometry, Group, Mesh, MeshStandardMaterial} from "three";
            const body = new Mesh(new BoxGeometry(1.8,1.3,4.5), new MeshStandardMaterial());
            body.name = "r34-test-shell";
            body.material.name = "rNissan_SkylineGTRR34F2_1999Paint_Material1";
            const asset = {scene:new Group().add(body), animations:[]};
            export const useAssetGLTF = () => asset;`;
        },
      }],
    });
    const {VehiclePreviewModel} = await vite.ssrLoadModule("/src/game/preview/VehiclePreviewModel.tsx");
    const {useGarageRimPreview} = await vite.ssrLoadModule("/src/game/heroes/garageRimPreview.ts");
    extend(THREE);
    renderer = createRoot(document.querySelector("canvas"));
    await renderer.configure({frameloop:"never", size:{width:390,height:844,top:0,left:0},
      gl:{render(){}, setSize(){}, setPixelRatio(){}, getPixelRatio:()=>1}});
    // A paint rig can become ready while the user is already previewing stripes.
    const wrap = {id:"skyline34", style:2, ink:"#f50000", accent:"#ffcc00"};
    useGarageRimPreview.setState({wrap});
    const motion = {current:new THREE.Group()};
    await act(async () => {
      renderer.render(h("primitive", {object:motion.current}, h(VehiclePreviewModel, {
        platform:[6,6], model:wrap.id, motion, active:true, summon:true, garageOpen:true,
      })));
    });
    for (const preview of [wrap, null, wrap, null]) {
      await act(async () => useGarageRimPreview.setState({wrap:preview}));
      const shader = {...THREE.ShaderLib.standard, uniforms:{}};
      motion.current.getObjectByName("r34-test-shell").material.onBeforeCompile(shader);
      assert.equal(shader.uniforms.avStyle?.value,preview?.style);
      assert.equal(shader.uniforms.avSkylineStock?.value,1);
    }
  } finally {
    if (renderer) await act(async () => renderer.unmount());
    await vite?.close();
    dom.window.close();
    for (const [key, descriptor] of original) {
      if (descriptor) Object.defineProperty(globalThis,key,descriptor);
      else delete globalThis[key];
    }
  }
});
