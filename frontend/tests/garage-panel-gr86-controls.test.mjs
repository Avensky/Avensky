import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import test from "node:test";
import { JSDOM } from "jsdom";
import { act, createElement } from "react";
import ts from "typescript";
import { create } from "zustand";
import * as wing from "../src/vehicles/tools/gr86Wing.ts";
import models from "../scripts/pending-fleet.json" with { type: "json" };

const require = createRequire(import.meta.url);
// Exercise the actual TSX, shared KitCard and GameButton without launching a
// second WebGL renderer. Only runtime asset availability / async mount status
// are fixture inputs; physical fit is covered by garage-panel-gr86-wing.
function compile(path, dependencies={}) {
  const source=readFileSync(new URL("../src/"+path,import.meta.url),"utf8");
  const {outputText,diagnostics}=ts.transpileModule(source,{fileName:path,
    compilerOptions:{jsx:ts.JsxEmit.ReactJSX,module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022},reportDiagnostics:true});
  assert.equal((diagnostics??[]).filter(d=>d.category===ts.DiagnosticCategory.Error).length,0);
  const module={exports:{}};
  Function("require","module","exports",outputText)(name=>{
    if(Object.hasOwn(dependencies,name))return dependencies[name];
    if(name.endsWith(".css"))return {};
    return require(name);
  },module,module.exports);
  return module.exports;
}

test("GR86 shows distinct shared part cards, actual choice, pending state and factory return",async()=>{
  const {window}=new JSDOM("<main></main>",{pretendToBeVisual:true,url:"http://localhost"});
  const saved=new Map();
  let root;
  try{
    for(const [key,value] of Object.entries({window,document:window.document,navigator:window.navigator,
      HTMLElement:window.HTMLElement,Event:window.Event,IS_REACT_ACT_ENVIRONMENT:true})){
      saved.set(key,Object.getOwnPropertyDescriptor(globalThis,key));
      Object.defineProperty(globalThis,key,{configurable:true,writable:true,value});
    }
    const selection=compile("components/menus/selectionStyles.ts");
    const buttons=compile("components/GameButton.tsx",{"./menus/selectionStyles":selection});
    const kit=compile("game/heroes/KitCard.tsx",{"../../components/GameButton":buttons});
    const roadMetadata=new Map(models.map(row=>[row.id,row]));
    const preview=compile("game/preview/gr86WingPreview.ts",{
      zustand:{create},"@react-three/fiber":{useThree:()=>()=>{}},
      "../../assets/runtimeAssets":{assetAvailable:()=>true},
      "../../vehicles/stagingTestVehicles":{roadMetadata},
      "./disposeVehicleAsset":{disposeVehicleAsset:()=>{}},
      "./loadTrialPreview":{loadTrialPreview:()=>{throw Error("No private load in UI test")}},
      "../../vehicles/tools/gr86Wing":wing,
    });
    const {Gr86WingControls}=compile("vehicles/cosmetics/Gr86WingControls.tsx",{
      "../../game/heroes/KitCard":kit,"../../game/preview/gr86WingPreview":preview,
      "../tools/gr86Wing":wing,
    });
    const {createRoot}=await import("react-dom/client");
    const state=preview.useGr86WingPreview;
    root=createRoot(document.querySelector("main"));
    const rz="review-gr86-zn8-xeno-rz",wide=wing.otherGr86Wing(rz),pandem="review-gr86-zn8-pandem-v1";
    const get=choice=>document.querySelector('[data-gr86-wing-choice="'+choice+'"]');
    const choices=()=>[...document.querySelectorAll("[data-gr86-wing-choice]")];
    const selected=()=>choices().filter(n=>n.getAttribute("aria-pressed")==="true").map(n=>n.dataset.gr86WingChoice);
    const set=async(id,choice,status)=>act(async()=>state.setState({preview:{id,choice,status}}));
    const mount=async id=>{
      await set(id,"factory","ready");
      await act(async()=>root.render(createElement(Gr86WingControls,{key:id,id})));
      await act(async()=>{
        document.querySelector("details").open=true;
        await new Promise(resolve=>window.setTimeout(resolve,0));
      });
      assert.equal(document.querySelector(".kit-grid").dataset.controllerColumns,"2");
      const art=choices().map(card=>{
        assert.ok(card.matches(".kit-card.vehicle-choice"));
        assert.ok(card.querySelector(".vehicle-choice-name").textContent);
        return card.querySelector(".vehicle-choice-art svg").innerHTML;
      });
      assert.equal(new Set(art).size,art.length,"each card has different depicted aero");
      assert.deepEqual(selected(),["factory"]);
    };
    const click=choice=>act(async()=>get(choice).click());
    const key=choice=>act(async()=>get(choice).dispatchEvent(new window.KeyboardEvent("keydown",{key:"Enter",code:"Enter",bubbles:true})));
    await mount(rz);
    assert.deepEqual(choices().map(n=>n.dataset.gr86WingChoice),["factory","removed",wide]);
    await key(wide);
    assert.equal(state.getState().preview.choice,wide);
    assert.deepEqual(selected(),["factory"],"a pending part is not advertised as fitted");
    assert.equal(document.querySelector(".kit-grid").getAttribute("aria-busy"),"true");
    await set(rz,wide,"applied");assert.deepEqual(selected(),[wide]);
    await click("removed");assert.equal(state.getState().preview.choice,"removed");
    await set(rz,"removed","applied");assert.deepEqual(selected(),["removed"]);
    await act(async()=>{
      document.querySelector("details").open=false;
      await new Promise(resolve=>window.setTimeout(resolve,0));
    });
    assert.equal(state.getState().preview.choice,"factory","closing the layer restores original");
    await mount(wide);
    await click(rz);await set(wide,rz,"unavailable");
    assert.deepEqual(selected(),["factory"]);
    assert.equal(get(rz).getAttribute("aria-disabled"),"true");
    await click("factory");assert.equal(state.getState().preview.choice,"factory");
    await mount(pandem);
    assert.deepEqual(choices().map(n=>n.dataset.gr86WingChoice),["factory","removed"],"no unverified cross-fit");
    await key("removed");await set(pandem,"removed","applied");assert.deepEqual(selected(),["removed"]);
    await act(async()=>root.unmount());root=undefined;
    assert.equal(state.getState().preview.choice,"factory","unmount restores original");
  }finally{
    if(root)await act(async()=>root.unmount());
    window.close();
    for(const [key,desc] of saved){if(desc)Object.defineProperty(globalThis,key,desc);else delete globalThis[key];}
  }
});
