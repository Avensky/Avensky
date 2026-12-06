import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { signalApproach, signalIndication } from "../src/worldBuilder/props/trafficSignal.ts";
import { streetProp } from "../src/worldBuilder/props/streetPropCatalog.ts";
import { streetLampPower } from "../src/worldBuilder/scene/streetLampPower.ts";

test("opposing original signal heads agree and perpendicular traffic has all-red clearance", () => {
  for (const yaw of [-405, -90, -45, 0, 15, 45, 80, 135, 180, 270, 430]) {
    assert.equal(signalApproach(yaw), signalApproach(yaw + 180));
    assert.notEqual(signalApproach(yaw), signalApproach(yaw + 90));
  }
  assert.deepEqual([0, 21.999, 22, 25.999, 26, 27.999, 28, 50, 54, 56].map(t =>
    [signalIndication(0, t), signalIndication(1, t)]), [
    ["green","red"], ["green","red"], ["amber","red"], ["amber","red"], ["red","red"],
    ["red","red"], ["red","green"], ["red","amber"], ["red","red"], ["green","red"],
  ]);
  for (let t = -56; t < 112; t += .25) {
    assert.ok(signalIndication(0, t) === "red" || signalIndication(1, t) === "red");
    assert.equal(signalIndication(0,t), signalIndication(0,t + 56));
  }
});

test("signal fixture meshes resolve from the fitted roadworks kit", () => {
  for (const [id, node] of [["downtown-signal-post","Downtown_SignalPost"], ["downtown-signal-head","Downtown_SignalHead"]]) {
    assert.equal(streetProp(id).source,"/models/roads/Downtown_Roadworks.glb");
    assert.equal(streetProp(id).node, node);
  }
  assert.equal(streetProp("harbor-lamp").source, "/models/world/harbor-street-props.glb");
});

test("outdoor fixtures dim in clear daylight and light the street at dusk or in heavy weather", () => {
  assert.equal(streetLampPower(0, .2, .1), 0);
  assert.equal(streetLampPower(.5, .2, .1), .5);
  assert.equal(streetLampPower(1, .2, .1), 1);
  assert.equal(streetLampPower(0, .95, .1), 1);
  assert.equal(streetLampPower(0, .2, .8), 1);
});

test("a failed Harbor prop kit leaves both detailed signal batches and their working lenses mounted", async () => {
  const [{createServer}, {createElement}, {renderToString}] = await Promise.all([
    import("vite"), import("react"), import("react-dom/server"),
  ]);
  const server = await createServer({
    root: fileURLToPath(new URL("../", import.meta.url)),
    optimizeDeps: {noDiscovery: true, include: []},
    server: {middlewareMode: true, hmr: false, ws: false}, appType: "custom", logLevel: "error",
    plugins: [{name: "partial-street-kit", enforce: "pre",
      resolveId(id, importer) {
        if (!importer?.endsWith("/props/StreetPropMeshes.tsx")) return;
        if (id.endsWith("/useAssetGLTF")) return "\0test-street-glb";
        if (id.endsWith("/TrafficSignalLenses")) return "\0test-street-lenses";
      },
      load(id) {
        if (id === "\0test-street-glb") return `
          import { Mesh } from "three";
          export function useAssetGLTF(source) {
            if (source.includes("harbor-street-props")) throw Error("missing Harbor kit");
            return {nodes:{Downtown_SignalPost:new Mesh(),Downtown_SignalHead:new Mesh()}};
          }`;
        if (id === "\0test-street-lenses") return `
          import {createElement} from "react";
          export const TrafficSignalLenses = ({items}) => createElement("i", {"data-heads": items.length});`;
      },
    }],
  });
  try {
    const {StreetPropInstances} = await server.ssrLoadModule("/src/worldBuilder/props/StreetPropMeshes.tsx");
    const objects = ["harbor-bin","downtown-signal-post","harbor-lamp","downtown-signal-head","downtown-signal-head"]
      .map((piece,id) => ({piece,id:String(id)}));
    const html = renderToString(createElement(StreetPropInstances, {
      objects, live:true, renderFallback:owners=>createElement("span", {"data-fallback":owners.map(o=>o.id).join(",")}),
    }));
    assert.deepEqual([...html.matchAll(/data-fallback="([^"]+)"/g)].map(match=>match[1]), ["0,2"]);
    assert.equal((html.match(/<instancedMesh\b/g)??[]).length, 2);
    assert.match(html, /data-heads="2"/);
  } finally { await server.close(); }
});
