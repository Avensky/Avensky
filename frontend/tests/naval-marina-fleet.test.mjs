import assert from "node:assert/strict";
import test from "node:test";
import { enabledMarinaVite } from "./fixtures/enabled-marina.mjs";
import { createElement } from "react";
import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { createServer } from "vite";
import marina from "../../avenlab-server/src/assets/staging-marina-layout.json" with { type: "json" };
import { stagingRelease } from "../scripts/staging-release.mjs";
import assets from "../scripts/staging-marina-fleet.json" with { type: "json" };

import { kayakSeat, kayakSeatAtWaterline, kayakSeatEye, unpoweredBoatPropulsion } from "../src/vehicles/boatPropulsion.ts";
import { controllerDrive } from "../src/controls/controllerDrive.ts";
import { selectAudibleVehicles } from "../src/audio/vehicleSoundModel.ts";
const idFor = slug => "stage-marina-" + slug;
// Local eye points independently fitted to each private helm or bridge deck, measured from the keel.
const eyeHeights = { "red-center-console": 1.82, "classic-wood-runabout": 1.33,
  "flybridge-cruiser": 5.05, "stepped-glass-superyacht": 8.39, "cruising-catamaran": 2.65, "blue-sail-dinghy": 1.483,
  "solo-wood-kayak": .873, "tandem-wood-kayak": .883 };
const release = { id: "marina-test", paths: Object.fromEntries(assets.map(({url}) => [url, true])) };

test("the installed release only offers boats enabled in Harbor Flight & Marina", async t => {
  const installed = stagingRelease();
  const vite = await createServer({
    ...enabledMarinaVite, plugins: [],
    define: { __STAGING_ASSET_RELEASE__: JSON.stringify({ id: installed.id, paths: installed.assets }) },
  });
  t.after(() => vite.close());
  const { availableFleet, availableMarinaPreviews } = await vite.ssrLoadModule("/src/game/social/stagingFleet.ts");
  const boats = availableFleet().filter(craft => craft.motion === "boat");
  assert.ok(boats.some(craft => craft.id === "stage-harbor-rib"));
  assert.equal(boats.length, marina.collectionEnabled ? 24 : 16);
  assert.equal(availableMarinaPreviews().length, marina.collectionEnabled ? 8 : 0);
});

test("the Fleet picker can launch and inspect all eight distinct private collection boats", async t => {
  const vite = await createServer({ ...enabledMarinaVite, define: { __STAGING_ASSET_RELEASE__: JSON.stringify(release) } });
  const { stagingTestVehicle } = await vite.ssrLoadModule("/src/vehicles/stagingTestVehicles.ts");
  const { stagingSceneryFor } = await vite.ssrLoadModule("/src/worldBuilder/props/stagingScenery.ts");
  t.after(() => vite.close());
  const { StagingFleetPicker } = await vite.ssrLoadModule("/src/game/social/StagingFleetPicker.tsx");
  const { useSocialStore } = await vite.ssrLoadModule("/src/store/social/socialStore.ts");
  const { SailInstruments } = await vite.ssrLoadModule("/src/vehicles/SailInstruments.tsx");
  const { windBearingLabel } = await vite.ssrLoadModule("/src/vehicles/boatPropulsion.ts");
  assert.equal(renderToStaticMarkup(createElement(SailInstruments)), "");
  assert.deepEqual([null, 0, -22.5, 65, -180].map(windBearingLabel),
    ["Calm", "Dead ahead", "23° port", "65° starboard", "Astern"]);
  const { DRIVER_EYE_SOCKETS } = await vite.ssrLoadModule("/src/components/camera/driverCameraProfile.ts");
  const view = { current_world_id: 7, worlds: [{id: 7, staging_marina: true}] };
  // React server rendering uses the store's initial snapshot.
  useSocialStore.getInitialState().view = view;
  const render = () => renderToStaticMarkup(createElement(StagingFleetPicker));
  const html = render();
  const boatGroup = html.match(/<optgroup label="Boats and ships">(.*?)<\/optgroup>/s)?.[1];
  assert.ok(boatGroup);
  const { availableFleet, availableMarinaPreviews } = await vite.ssrLoadModule("/src/game/social/stagingFleet.ts");
  const previews = availableMarinaPreviews();
  assert.equal(previews.length, 8);
  assert.equal(availableFleet().filter(craft => craft.id.startsWith("stage-marina-")).length, 8);
  for (const boat of marina.collectionMoorings) {
    assert.equal(html.split('value="' + boat.piece + '"').length, 2, boat.piece + " appears exactly once");
    assert.ok(boatGroup.includes('value="' + boat.piece + '"'), boat.piece);
    assert.equal(previews.find(preview => preview.id === boat.piece)?.url, stagingSceneryFor(boat.piece).urls[1]);
    const craft = stagingTestVehicle(boat.piece);
    const scenery = stagingSceneryFor(boat.piece);
    assert.equal(craft.url, scenery.urls[0]);
    assert.ok(craft.url.endsWith("-helm.glb"));
    assert.deepEqual(craft.transform.size, boat.size);
    assert.deepEqual(craft.transform.rawSize, boat.size);
    assert.deepEqual(craft.dimensions, boat.size);
    assert.equal(craft.transform.yaw, 0);
    assert.equal(craft.originY, boat.draft);
    const [x, y, z] = kayakSeatEye(boat.piece) ?? DRIVER_EYE_SOCKETS[boat.piece];
    assert.ok(Math.abs(x) < boat.size[0]/2 && y > 0 && Math.abs(z) < boat.size[2]/2, boat.piece);
    assert.ok(Math.abs(y + boat.draft - eyeHeights[boat.piece.slice("stage-marina-".length)]) < .001, boat.piece);
  }
  view.worlds[0].staging_marina = false;
  assert.equal(render(), "");
});

test("the regional Fleet picker offers road trials, the Shelter Island RIB and selectable aircraft from all four airports", async t => {
  const paths = { ...stagingRelease().assets, ...release.paths };
  const vite = await createServer({ ...enabledMarinaVite, define: { __STAGING_ASSET_RELEASE__: JSON.stringify({ id: "regional", paths }) } });
  t.after(() => vite.close());
  const { StagingFleetPicker } = await vite.ssrLoadModule("/src/game/social/StagingFleetPicker.tsx");
  const { useSocialStore } = await vite.ssrLoadModule("/src/store/social/socialStore.ts");
  const { useWorldStore } = await vite.ssrLoadModule("/src/store/world/worldStore.ts");
  const { useNetworkStore } = await vite.ssrLoadModule("/src/store/session/networkStore.ts");
  const map = JSON.parse(readFileSync(new URL("../../avenlab-server/src/assets/blocks/binational_practice_colliders.json", import.meta.url)));
  useWorldStore.getInitialState().map = map;
  useSocialStore.getInitialState().view = { current_world_id: 11, worlds: [{id: 11, map: map.map_id, regional_flight: true}] };
  const renderFor = vehicle => {
    useNetworkStore.setState({ playerId: "captain", snapshot: { entities: [{id: "captain", vehicle_id: vehicle}] } });
    return renderToStaticMarkup(createElement(StagingFleetPicker));
  };
  const flight = renderFor("stage-southwest-737");
  const departures = flight.match(/Departure runway<select[^>]*>(.*?)<\/select>/s)?.[1];
  assert.deepEqual([...departures.matchAll(/value="regional-runway-([^"]+)"/g)].map(match => match[1]), ["san", "myf", "sdm", "tij"]);
  assert.match(flight, /Arrival runway/);
  assert.match(flight, /Start practice flight/);
  const road=renderFor("stage-supra-1998");
  assert.match(road,/stage-nissan-gt-r-black-edition/);
  assert.match(road,/stage-supra-1998/);
  assert.match(road,/stage-city-bus/);
  assert.doesNotMatch(road,/stage-forklift|stage-tatra-815|stage-zbl-excavator|Departure runway/);
  assert.match(road,/Switch vehicle/);
  const boat = renderFor("stage-harbor-rib");
  const boats = boat.match(/<optgroup label="Boats and ships">(.*?)<\/optgroup>/s)?.[1];
  assert.deepEqual([...boats.matchAll(/value="([^"]+)"/g)].map(match => match[1]), ["stage-harbor-rib"]);
  assert.match(boat, /Cast off from the Shelter Island marina/);
  assert.match(boat, /Launch Harbor RIB/);
  assert.doesNotMatch(boat, /Departure runway|Board kayak bow seat/);
});

test("sails and paddles have dedicated signed controls, measured cameras, and silent powertrains", () => {
  for (const [slug, kind] of [["cruising-catamaran", "sail"], ["blue-sail-dinghy", "sail"],
    ["solo-wood-kayak", "paddle"], ["tandem-wood-kayak", "paddle"]]) {
    const id = idFor(slug);
    assert.equal(unpoweredBoatPropulsion(id), kind);
    assert.deepEqual(selectAudibleVehicles([{id: "me", vehicle_id: id, position: [0,0,0],
      vehicle_mask: 65535, speed: 3, wheels: []}], [0,0,0], "me", 4), []);
  }
  assert.equal(unpoweredBoatPropulsion(idFor("red-center-console")), undefined);
  assert.deepEqual(kayakSeat(idFor("solo-wood-kayak")), [-.17, .133, 0]);
  assert.equal(kayakSeat(idFor("solo-wood-kayak"), 1), undefined);
  const tandem = idFor("tandem-wood-kayak");
  assert.ok(kayakSeat(tandem, 0)[2] < kayakSeat(tandem, 1)[2]);
  assert.ok(Math.abs(kayakSeatAtWaterline(tandem, 1)[1] - .005) < 1e-6);
  assert.ok(Math.abs(kayakSeatEye(tandem, 1)[1] - .745) < 1e-6);
  assert.equal(kayakSeat(tandem, 2), undefined);
  for (const automatic of [true, false]) {
    assert.deepEqual(controllerDrive(0, .8, 0, automatic, true), {throttle: -.8, brake: 0});
    assert.deepEqual(controllerDrive(.5, .25, .8, automatic, true), {throttle: .25, brake: 0});
    assert.deepEqual(controllerDrive(.5, .5, .8, automatic, true), {throttle: 0, brake: 0});
    assert.deepEqual(controllerDrive(0, 0, -.5, automatic, true), {throttle: -.5, brake: 0});
    assert.deepEqual(controllerDrive(0, 0, 0, automatic, true), {throttle: 0, brake: 0});
  }
});
