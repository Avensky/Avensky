import assert from "node:assert/strict";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { JSDOM } from "jsdom";
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { createServer } from "vite";
import { region, ground } from "../src/worldBuilder/generation/binationalGeo.ts";
import { sanDiegoGolf } from "../src/worldBuilder/generation/sanDiegoGolf.ts";
import { sanDiegoWaterfront } from "../src/worldBuilder/generation/sanDiegoWaterfront.ts";

test("the regional atlas locates individual golf courses and clubhouses and preserves the waterfront export", async t => {
  const dom = new JSDOM("<main id='root'></main>", {url:"http://localhost/previews/binational-atlas.html?layer=golf-courses"});
  const globals = {window:dom.window,document:dom.window.document,location:dom.window.location,history:dom.window.history,
    ResizeObserver:class { observe() {} disconnect() {} },IS_REACT_ACT_ENVIRONMENT:true};
  const original = new Map(Object.keys(globals).map(key => [key,Object.getOwnPropertyDescriptor(globalThis,key)]));
  for (const [key,value] of Object.entries(globals)) Object.defineProperty(globalThis,key,{configurable:true,value,writable:true});
  const vite = await createServer({root:fileURLToPath(new URL("..",import.meta.url)),configFile:false,
    appType:"custom",logLevel:"error",optimizeDeps:{noDiscovery:true,include:[]},oxc:{jsx:{runtime:"automatic"}},server:{middlewareMode:true,hmr:false,ws:false}});
  const {Atlas} = await vite.ssrLoadModule("/previews/binational-atlas.tsx");
  const node=document.querySelector("main"),root=createRoot(node);
  t.after(async () => {
    await act(async () => root.unmount());
    await vite.close();
    for(const [key,descriptor] of original) {
      if(descriptor)Object.defineProperty(globalThis,key,descriptor);else delete globalThis[key];
    }
    dom.window.close();
  });
  const select = label => node.querySelector(`select[aria-label="${label}"]`);
  const pick = async (label,value) => {
    const control=select(label);
    assert.ok(control,`missing ${label} selector`);
    await act(async () => {control.value=value;control.dispatchEvent(new dom.window.Event("change",{bubbles:true}));});
  };
  const mount = key => act(async () => root.render(createElement(Atlas,{key})));
  const native = () => new URL(node.querySelector("a.native").href).searchParams;
  await mount("courses");
  assert.equal(select("Explore").value,"Golf courses");
  assert.equal(select("Map extent").value,"layer");
  assert.equal(select("Golf course").options.length,sanDiegoGolf.length);
  const golf=sanDiegoGolf.find(site=>site.id==="balboa-park-golf-course");
  await pick("Golf course",golf.id);
  assert.equal(new URL(location.href).searchParams.get("place"),golf.id);
  assert.equal(select("Map extent").value,"place");
  assert.equal(node.querySelector("h2").textContent,golf.name);
  assert.equal(node.querySelector(".venue-status").textContent,"Reference pin");
  const {x,z}=region.project(golf.lon,golf.lat);
  assert.deepEqual(native().get("target").split(",").map(Number),[x,ground(x,z)+4,z]);
  assert.equal(native().get("map"),"binational_practice");
  assert.ok([...node.querySelectorAll("a")].some(a=>a.href===golf.locationSource));

  await pick("Explore","Yacht clubs");
  assert.equal(select("Map extent").value,"layer");
  assert.equal(new URL(location.href).searchParams.get("place"),null);
  assert.equal(new URL(location.href).searchParams.get("layer"),"yacht-clubs");
  const clubs=sanDiegoWaterfront.filter(site=>site.kind==="yacht club");
  assert.deepEqual([...select("Yacht club").options].map(o=>o.value),clubs.map(c=>c.id));
  await pick("Yacht club","southwestern-yacht-club");
  assert.equal(node.querySelector(".venue-status").textContent,"Reference pin");
  history.replaceState(null,"","?place=sd-yacht-club");
  await mount("saved-url");
  assert.equal(select("Explore").value,"Yacht clubs");
  assert.equal(node.querySelector(".venue-status").textContent,"Modeled in the regional world");
  assert.equal(node.querySelector("a.native").textContent,"Visit the modeled waterfront");
  assert.equal(native().get("time"),"240");
  let blob;
  t.mock.method(URL,"createObjectURL",data=>{blob=data;return "blob:atlas-export";});
  t.mock.method(dom.window.HTMLAnchorElement.prototype,"click",()=>{});
  await act(async () => node.querySelector("button.secondary").click());
  const {features}=JSON.parse(await blob.text());
  assert.equal(new Set(features.map(f=>f.id)).size,features.length);
  for(const site of [...sanDiegoGolf,...clubs]) {
    const feature=features.find(f=>f.id===site.id);
    assert.deepEqual(feature.geometry,{type:"Point",coordinates:[site.lon,site.lat]});
    assert.equal(feature.properties.representation,site.id==="sd-yacht-club"?"modeled":"reference");
    assert.equal(feature.properties.layer,site.kind==="yacht club"?"Waterfront":"Golf courses");
  }
  await pick("Explore","Waterfront");
  assert.ok([...select("Waterfront site").options].some(o=>o.value==="marriott-marquis-marina"));
  assert.equal(select("Map extent"),null);
  assert.equal(node.querySelector(".map-controls button").textContent,"Zoom to selection");
});
