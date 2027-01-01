import assert from "node:assert/strict";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { JSDOM } from "jsdom";
import { act, createElement } from "react";
import { createServer } from "vite";

test("The street review generates each I-5 approach and Palm to Orange on demand without stale results", async () => {
  const {window} = new JSDOM('<div id="root"></div>', {url:"http://localhost/", pretendToBeVisual:true});
  const {document, localStorage, HTMLElement, Element, Event, CustomEvent} = window;
  const globals = {window, document, localStorage, HTMLElement, Element, Event, CustomEvent, IS_REACT_ACT_ENVIRONMENT:true};
  const previous = new Map(Object.keys(globals).map(k=>[k, Object.getOwnPropertyDescriptor(globalThis,k)]));
  for (const [k,value] of Object.entries(globals)) Object.defineProperty(globalThis,k,{value,configurable:true});
  window.HTMLCanvasElement.prototype.getContext=()=>null;
  let root, vite;
  try {
    const {createRoot}=await import("react-dom/client");
    let loaded=false,strandLoaded=false;
    vite=await createServer({root:fileURLToPath(new URL("../",import.meta.url)), configFile:false,
      esbuild:{jsx:"automatic"}, optimizeDeps:{noDiscovery:true}, appType:"custom", logLevel:"error",
      plugins:[{name:"review-test", enforce:"pre", load(id){
        if (id.endsWith(".css")) return "";
        // Load the real bridge fit through Node so the SSR transform avoids
        // compiling the entire editor placement catalog for this panel.
        if (id.endsWith("/roads/registeredStreets.ts"))
          return 'import {createRequire} from "node:module"; export const {islandBoundDeck}=createRequire(import.meta.url)("./registeredStreets.ts");';
        if (id.endsWith("/roads/coronadoCorridor.ts")) loaded=true;
        if (id.endsWith("/roads/strandCorridor.ts")) strandLoaded=true;
      }}], server:{middlewareMode:true,hmr:false,ws:false,watch:null}});
    const load=file=>vite.ssrLoadModule("/src/worldBuilder/"+file);
    const {CorridorReview}=await load("panels/CorridorReview.tsx");
    root=createRoot(document.getElementById("root"));
    await act(async()=>root.render(createElement(CorridorReview)));
    const review=document.querySelector(".ww-corridor");
    review.querySelector("summary").click();
    const click=label=>[...review.querySelectorAll('[role="button"],button')].find(b=>b.textContent===label).click();
    const before=JSON.stringify(localStorage);
    assert.equal(loaded,false);
    for (const approach of ["northbound","southbound"]) {
      if (approach==="southbound") await act(async()=>click("I-5 South"));
      assert.equal(review.querySelector("svg"),null);
      let route;
      await act(async()=>{
        click("Generate corridor");
        const {buildCoronadoCorridor}=await load("roads/coronadoCorridor.ts");
        route=buildCoronadoCorridor(approach);
      });
      assert.match(review.textContent,/Last native check failed · Drive blocked/);
      assert.ok(review.textContent.includes((route.lengthM/1000).toFixed(2)+" km"));
      assert.ok(review.textContent.includes(route.maxGradePct.toFixed(1)+"%"));
      assert.equal(review.querySelectorAll(".ww-route-overview polyline").length,route.sections.filter(s=>s.guide.length).length);
      assert.ok(review.querySelectorAll(".ww-joint-plan polygon").length>10);
      const join=review.querySelector("select");
      assert.equal(join.selectedOptions[0].textContent,"Orange Avenue");
      const oldPlan=review.querySelector(".ww-joint-plan svg").innerHTML;
      await act(async()=>{join.value="1";join.dispatchEvent(new Event("change",{bubbles:true}));});
      assert.notEqual(review.querySelector(".ww-joint-plan svg").innerHTML,oldPlan);
      assert.equal(review.querySelectorAll("svg path").length,route.holds.length);
      assert.deepEqual([...review.querySelectorAll("li")].map(li=>li.textContent),route.holds.map(h=>h.name));
      assert.deepEqual([...review.querySelectorAll("tbody tr")].map(tr=>[
        tr.cells[0].firstChild.textContent,+tr.cells[1].textContent,+tr.cells[2].textContent
      ]),route.sections.map(s=>[s.name,s.lanes,s.opposing]));
    }
    await act(async()=>click("9th → Orange"));
    assert.equal(review.querySelector("svg"),null);
    assert.equal(strandLoaded,false);
    let strand;
    await act(async()=>{
      click("Generate corridor");
      const {buildStrandCorridor}=await load("roads/strandCorridor.ts");
      strand=buildStrandCorridor();
    });
    assert.match(review.textContent,/Palm at 9th Street to Orange Avenue/);
    assert.doesNotMatch(review.textContent,/Drive blocked|I-5 South exit/);
    assert.ok(review.textContent.includes((strand.lengthM/1000).toFixed(2)+" km"));
    assert.equal(review.querySelectorAll(".ww-route-overview polyline").length,strand.sections.length);
    assert.deepEqual([...review.querySelectorAll("svg text")].map(t=>t.textContent),["9th","Orange"]);
    assert.deepEqual([...review.querySelectorAll("tbody tr")].map(tr=>[...tr.cells].map(c=>c.textContent)),
      strand.sections.map(s=>[s.name,(s.startM/1000).toFixed(2),(s.lengthM/1000).toFixed(2)]));
    for (const [label,direction,turn,count] of [["Orange → Bridge","toBridge","Orange & 4th Street",23],
      ["Bridge → Orange","fromBridge","Orange & 3rd Street",24]]) {
      await act(async()=>click(label));
      await act(async()=>{
        click("Generate corridor");
        await load("roads/coronadoIslandPavement.ts");
      });
      assert.match(review.textContent,/mapped stops/);
      assert.match(review.textContent,/gap in the installed pavement/);
      const select=review.querySelector("select");
      assert.equal(select.options.length,count);
      assert.equal(select.selectedOptions[0].textContent,turn);
      const initial=select.selectedIndex;
      await act(async()=>click("Next"));
      assert.equal(select.selectedIndex,initial+1);
      await act(async()=>click("Previous"));
      assert.equal(select.selectedIndex,initial);
      assert.ok(review.querySelectorAll(".ww-joint-plan polygon").length>3,direction);
    }
    await act(async()=>click("I-5 North"));
    assert.equal(review.querySelector("svg"),null);
    assert.equal(JSON.stringify(localStorage),before);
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
