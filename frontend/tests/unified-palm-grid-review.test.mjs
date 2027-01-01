import assert from "node:assert/strict";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { JSDOM } from "jsdom";
import { act, createElement } from "react";
import { createServer } from "vite";

test("Palm grid carries Saturn lane suggestions south and protects local field checks", async () => {
  const {window} = new JSDOM('<div id="root"></div>', {url:"http://localhost/", pretendToBeVisual:true});
  const {document, localStorage, HTMLElement, Element, Event, CustomEvent} = window;
  const globals = {window, document, localStorage, HTMLElement, Element, Event, CustomEvent, IS_REACT_ACT_ENVIRONMENT:true};
  const previous = new Map(Object.keys(globals).map(k=>[k, Object.getOwnPropertyDescriptor(globalThis,k)]));
  for (const [k,value] of Object.entries(globals)) Object.defineProperty(globalThis,k,{value,configurable:true});
  window.HTMLCanvasElement.prototype.getContext=()=>null;
  let root, vite;
  try {
    const {createRoot}=await import("react-dom/client");
    let loaded=false;
    vite=await createServer({root:fileURLToPath(new URL("../",import.meta.url)), configFile:false,
      esbuild:{jsx:"automatic"}, optimizeDeps:{noDiscovery:true}, appType:"custom", logLevel:"error",
      plugins:[{name:"review-test", enforce:"pre", load(id){
        if (id.endsWith(".css")) return "";
        if (id.endsWith("/roads/palmGrid.ts")) loaded=true;
      }}], server:{middlewareMode:true,hmr:false,ws:false}});
    const load=file=>vite.ssrLoadModule("/src/worldBuilder/"+file);
    const {PalmGridReview}=await load("panels/PalmGridReview.tsx");
    root=createRoot(document.getElementById("root"));
    const mount=async key=>{
      await act(async()=>root.render(createElement(PalmGridReview,{key})));
      const panel=document.querySelector(".ww-palm-grid");
      assert.equal(panel.querySelector("svg"),null);
      return panel;
    };
    let panel=await mount(0);
    assert.equal(loaded,false);
    async function open() {
      await act(async()=>{
        panel.open=true;
        panel.dispatchEvent(new Event("toggle"));
        await load("roads/palmGrid.ts");
      });
      assert.ok(panel.querySelector("svg"),panel.textContent);
    }
    await open();
    const input=i=>panel.querySelectorAll("select")[i];
    const choose=async(i,value)=>act(async()=>{
      input(i).value=value;
      input(i).dispatchEvent(new Event("change",{bubbles:true}));
    });
    const press=async label=>act(async()=>[...panel.querySelectorAll('[role="button"],button')]
      .find(b=>b.textContent===label).click());
    const verify=async()=>act(async()=>panel.querySelectorAll('input[type="checkbox"]')[1].click());
    const first="saturn-palm-donax", second="saturn-donax-coronado", north="saturn-plaza-palm";
    assert.equal(input(1).value,first);
    assert.ok(panel.querySelectorAll("svg polyline").length>3);
    assert.equal(panel.querySelectorAll("svg circle[data-endpoint]").length,2);
    assert.equal(panel.querySelectorAll("svg circle[data-traffic-circle]").length,1);
    await press("Elm & 8th circle");
    assert.equal(input(1).value,"shore-eighth-elm");
    assert.ok(panel.querySelector('svg[aria-label^="LiDAR-derived"]'));
    await press("MTS stops at 8th");
    assert.equal(input(1).value,"ib-9th");
    assert.match(panel.textContent,/MTS 933 · 8th St/);
    assert.match(panel.textContent,/MTS 934 · 8th St/);
    await choose(0,"Saturn Blvd");
    await choose(1,first);
    const count=()=>[input(2).value,input(3).value,panel.querySelector("input").checked];
    await choose(1,north);
    assert.match(panel.textContent,/4 southbound and 2 northbound/);
    const before=count();
    await choose(1,first);
    assert.match(panel.textContent,/2 southbound and 4 northbound/);
    assert.deepEqual(count(),["2","2",false]);
    await choose(3,"1");
    await act(async()=>panel.querySelector("input").click());
    await press("Apply lanes");
    await choose(1,second);
    assert.deepEqual(count(),["2","1",true]);
    assert.match(panel.querySelector('[role="status"]').textContent,/Suggested/);
    await verify();
    await press("Apply lanes");
    await choose(1,first);
    await choose(2,"1");
    await press("Apply lanes");
    await choose(1,north);
    assert.deepEqual(count(),before);
    panel=await mount(1);
    await open();
    await choose(1,second);
    assert.deepEqual(count(),["2","1",true]);
    assert.match(panel.querySelector('[role="status"]').textContent,/Verified/);
    assert.ok(input(2).disabled);
    await verify();
    await press("Reset segment");
    assert.equal(input(2).value,"1");
    assert.match(panel.querySelector('[role="status"]').textContent,/Suggested/);
    await choose(0,"I-5 exits");
    await choose(1,"exitCoronadoSB");
    assert.match(panel.textContent,/one lane to two, then three/);
    assert.match(panel.textContent,/straight to Hollister St/);
    assert.equal(input(2).value,"1");
    await choose(0,"Thermal Ave");
    assert.match(panel.textContent,/Right turns only to and from eastbound Palm/);
    await choose(1,"thermal-ave-north");
    assert.match(panel.textContent,/Right turns only to and from westbound Palm/);
    await choose(0,"18th St");
    assert.match(panel.textContent,/Right turns only to and from eastbound Palm/);
    await choose(0,"Palm Ave");
    await choose(1,"palm-18th");
    assert.match(panel.textContent,/raised median runs continuously/);
    assert.doesNotMatch(panel.textContent,/Shared left-turn lane/);
    await press("Review shore route · 6.16 km");
    assert.equal(input(1).value,"south-saturn");
    await press("Next block");
    assert.equal(input(1).value,"south-18th");
    await choose(0,"Seacoast Dr");
    assert.match(panel.textContent,/Planned street/);
    await choose(1,"coast-dahlia-ave");
    assert.match(panel.textContent,/Turn right onto Palm/);
    await press("Next block");
    assert.equal(input(1).value,"old-palm-seacoast-dr");
    await verify();
    await press("Apply lanes");
    await press("Previous block");
    assert.match(panel.textContent,/1 verified/);
    await choose(0,"Palm Ave");
    await choose(1,"old-palm-carolina-st");
    assert.match(panel.textContent,/north on 7th/);
    await press("Back to Saturn");
    assert.equal(input(1).value,"south-saturn");
    for(const line of panel.querySelectorAll("svg polyline"))
      for(const pt of line.getAttribute("points").split(" ")) {
        const [x,z]=pt.split(",").map(Number);
        assert.ok(x>0 && x<334 && z>0 && z<177,pt);
      }
  } finally {
    if(root) await act(async()=>root.unmount());
    await vite?.close();
    window.close();
    for(const [k,descriptor] of previous) {
      if(descriptor) Object.defineProperty(globalThis,k,descriptor);
      else delete globalThis[k];
    }
  }
});
