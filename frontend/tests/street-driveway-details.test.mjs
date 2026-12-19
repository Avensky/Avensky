import assert from "node:assert/strict";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createServer } from "vite";
import { emptyLayout, layoutJSON, parseLayoutText } from "../src/worldBuilder/document/layoutDocument.ts";
import { placeSceneKit } from "../src/worldBuilder/generation/sceneKits.ts";

test("Object Details renders reopened street entrances and handles overlapping groups", async () => {
  const vite = await createServer({ configFile:false, appType:"custom",
    optimizeDeps:{noDiscovery:true}, server:{middlewareMode:true, hmr:false, ws:false, watch:null}, logLevel:"error" });
  try {
    const { StreetDrivewayDetails } = await vite.ssrLoadModule("/src/worldBuilder/panels/StreetDrivewayDetails.tsx");
    const placed = placeSceneKit(emptyLayout("driveway-details"), "street-access-2", null, [100,4,200], 37);
    const doc = parseLayoutText(layoutJSON(placed.layout));
    const group = doc.groups.find(g => g.id === placed.groupId);
    const streetId = doc.objects.find(o => o.piece === "section-street-2").id;
    const render = (layout, id) => renderToStaticMarkup(createElement(StreetDrivewayDetails, {doc:layout, streetId:id}));
    const saved = layoutJSON(doc);
    const details = render(doc, streetId);
    assert.ok(details.includes('data-connection-id="' + streetId + ':driveway"'));
    assert.match(details, /6\.4 m wide · Heading 127\.0°/);
    assert.match(details, /X 103\.16 · Y 4\.00 · Z 197\.62 m/);
    assert.match(details, /aria-label="Other saved street connections"/);
    assert.deepEqual([...details.matchAll(/data-connection-id="([^"]+)"/g)].map(match => match[1]), [
      streetId + ":driveway",
      streetId + ":road:start",
      streetId + ":road:end",
      doc.objects.find(item => group.objectIds.includes(item.id) && item.name === "Service alley").id + ":alley:start",
      doc.objects.find(item => group.objectIds.includes(item.id) && item.name === "Service alley").id + ":alley:end",
    ]);
    assert.match(details, /Street start/);
    assert.match(details, /Street end/);
    assert.match(details, /Service alley start/);
    assert.match(details, /Service alley end/);
    const aisle = doc.objects.find(item => item.id === group.id + "-6");
    assert.ok(render(doc, aisle.id).includes('data-connection-id="' + streetId + ':driveway"'));
    const alley = doc.objects.find(item => item.id === group.id + "-15");
    const alleyDetails = render(doc, alley.id);
    assert.match(alleyDetails, /aria-label="Service alley connection"/);
    assert.ok(alleyDetails.includes('data-connection-id="' + alley.id + ':alley:start"'));
    assert.match(alleyDetails, /Driveway entrance/);
    assert.ok(alleyDetails.includes('data-connection-id="' + alley.id + ':alley:end"'));
    const passThrough = structuredClone(doc);
    passThrough.objects.find(item => item.id === alley.id).solid = false;
    const reopened = parseLayoutText(layoutJSON(passThrough));
    assert.equal(render(reopened, alley.id), "");
    const remainingDetails = render(reopened, streetId);
    assert.ok(remainingDetails.includes('data-connection-id="' + streetId + ':driveway"'));
    assert.doesNotMatch(remainingDetails, /:alley:(start|end)/);
    const withoutAisle = structuredClone(doc);
    const aisleId = withoutAisle.objects.find(item => item.name.endsWith("parking aisle")).id;
    withoutAisle.objects = withoutAisle.objects.filter(item => item.id !== aisleId);
    for (const owner of withoutAisle.groups) owner.objectIds = owner.objectIds.filter(id => id !== aisleId);
    const reopenedWithoutAisle = parseLayoutText(layoutJSON(withoutAisle));
    assert.equal(render(reopenedWithoutAisle, streetId), "");
    const independentAlley = render(reopenedWithoutAisle, alley.id);
    assert.ok(independentAlley.includes('data-connection-id="' + alley.id + ':alley:start"'));
    assert.ok(independentAlley.includes('data-connection-id="' + alley.id + ':alley:end"'));
    assert.doesNotMatch(independentAlley, /:driveway/);
    assert.equal(render(doc, "missing"), "");
    assert.equal(render({...doc, groups:[]}, streetId), "");
    const ambiguous = render({...doc, groups:[group, {...group, id:"second-owner"}]}, streetId);
    assert.match(ambiguous, /Multiple groups claim this saved road connection/);
    assert.doesNotMatch(ambiguous, /data-connection-id/);

    const deadEnd = placeSceneKit(emptyLayout("dead-end-details"), "cul-de-sac", null, [85,5,-20], 79).layout;
    const reopenedDeadEnd = parseLayoutText(layoutJSON(deadEnd));
    const arm = reopenedDeadEnd.objects.find(item => item.terrain?.traffic === "street-approach");
    const deadEndDetails = render(reopenedDeadEnd, arm.id);
    assert.match(deadEndDetails, /aria-label="Dead-end street approach"/);
    assert.ok(deadEndDetails.includes('data-connection-id="' + arm.id + ':road"'));
    assert.match(deadEndDetails, /Heading -11\.0°/);
    assert.doesNotMatch(deadEndDetails, /Other saved street connections/);
    assert.equal(layoutJSON(doc), saved);
  } finally {
    await vite.close();
  }
});
