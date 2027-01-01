import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { act } from 'react';
import { vehicleBrowserFixture, frontend } from './helpers/vehicle-browser-fixture.mjs';

const catalog = JSON.parse(await readFile(resolve(frontend, 'src/vehicles/generated/assetCatalog.json'))).assets;
const seeds = JSON.parse(await readFile(resolve(frontend, 'src/vehicles/fleetSeeds.json')));
const full = model => catalog[model].model;
const near = model => catalog[model].lods.near;
const fleet = fixture => fixture.scene().getObjectByName('fleet-vehicle-preview');
const fullRequests = fixture => fixture.trace.filter(request => request.kind === 'full');
const assertReference = (fixture, model) => {
  assert.equal(fleet(fixture), undefined, model + ' does not display visibly damaged seed/far art');
  assert.equal(fixture.browse.getState().visibleVehicle, null, model + ' has no coherent published exterior yet');
  assert.equal(fixture.scene().getObjectByName('loading:Summoning vehicle'), undefined, model + ' settles the reference stage');
  assert.equal(fixture.studio.getState().availableVehicle, null);
};

test('Vehicle browsing promotes only the selected model for full inspection or customization', async t => {
  const fixture = await vehicleBrowserFixture();
  t.after(() => fixture.close());
  const { hasVehicleBrowseModel } = await fixture.load('game/preview/vehicleBrowsePolicy.ts');
  const { HEROES } = await fixture.load('store/alpha/alphaStore.ts');

  await t.test('the lightweight policy matches every embedded seed and excludes unsupported boats', () => {
    assert.equal(Object.keys(seeds).length, 15);
    assert.equal(HEROES.length, 17);
    for (const model of new Set([...Object.keys(seeds), ...HEROES.map(hero => hero.vehicle)])) {
      assert.equal(hasVehicleBrowseModel(model), Object.hasOwn(seeds, model), model);
      if (hasVehicleBrowseModel(model)) assert(catalog[model].lods.near, model + ' has an authored near LOD');
    }
    assert.equal(hasVehicleBrowseModel('unknown-car'), false);
  });

  await t.test('six cold road choices use references until coherent art arrives and request zero full GLBs', async t => {
    const models = ['brz', 'mini', 'ae86', 'supra', 'sierra', 'camaro'];
    // Warm only the JS module so Vite compilation cannot consume the settle
    // interval. All model requests are cold. Delayed imports have their own test.
    await fixture.load('game/preview/FleetVehiclePreview.tsx');
    assert.deepEqual(fixture.trace, []);
    // Count only the embedded traffic geometry, not unrelated base64 assets.
    const payloads = new Set(models.flatMap(model => seeds[model].map(part => part.data)));
    const decode = globalThis.atob;
    let decoded = 0;
    t.mock.method(globalThis, 'atob', data => {
      if (payloads.has(data)) decoded++;
      return decode(data);
    });
    for (const [index, model] of models.entries()) {
      if (index === 0) await fixture.render();
      else await fixture.select(model);
      await fixture.ready(() => fixture.lod.entries.has(near(model)));
      assertReference(fixture, model);
      assert.deepEqual(fullRequests(fixture), []);
      await fixture.settle(near(model));
      assert.equal(fleet(fixture)?.userData.tier, 'near');
      assert.equal(fixture.browse.getState().visibleVehicle, model, 'publication follows coherent art readiness');
      assert.equal(fixture.renderedAsset()?.name, near(model));
    }
    assert.deepEqual(fixture.trace.map(request => request.url), models.map(near));
    assert.equal(decoded, 0, 'the garage must not construct discarded traffic mesh parts');
    assert.equal(fixture.loadouts.getState().ownerId, 'browser-audit-owner');
    assert.equal(fixture.loadouts.getState().defaultHero, 'brz', 'browsing never changes the saved main vehicle');
  });

  await t.test('a quick pass through both ships skips heavy requests', async () => {
    const before = fixture.trace.length;
    for (const model of ['hawaii-rescue', 'louisiana']) {
      await fixture.select(model);
      assertReference(fixture, model);
      assert.equal(fixture.renderedAsset(), undefined);
    }
    assert.equal(fixture.trace.length, before);
    assert.deepEqual(fullRequests(fixture), []);
  });

  await t.test('a sustained marine selection loads its reduced exterior before inspection', async () => {
    const medium = catalog.louisiana.lods.medium;
    await fixture.ready(() => fixture.full.entries.has(medium));
    await fixture.settle(medium);
    assert.equal(fixture.browse.getState().visibleVehicle, 'louisiana');
    assert.equal(fixture.studio.getState().availableVehicle, null);
    assert.equal(fixture.full.entries.has(full('hawaii-rescue')), false);
    assert.equal(fixture.full.entries.has(full('louisiana')), false);
  });

  await t.test('Customize loads one full asset while retaining the exterior; Back keeps that detailed object', async () => {
    await fixture.select('brz');
    const exterior = fixture.renderedAsset();
    await fixture.customize();
    await fixture.ready(() => fixture.full.entries.has(full('brz')));
    assert.equal(fixture.renderedAsset(), exterior, 'the visible car stays on screen during detail loading');
    assert.equal(fixture.studio.getState().availableVehicle, null);
    assert.deepEqual(fullRequests(fixture).map(x => x.url), [catalog.louisiana.lods.medium, full('brz')]);
    await fixture.settle(full('brz'));
    const detailed = fixture.renderedAsset();
    assert.equal(detailed?.name, full('brz'));
    assert.equal(fixture.studio.getState().availableVehicle, 'brz');
    const count = fixture.trace.length;
    await fixture.back();
    assert.equal(fixture.renderedAsset(), detailed);
    await fixture.customize();
    assert.equal(fixture.renderedAsset(), detailed);
    assert.equal(fixture.trace.length, count, 'Back and reopening Customize reuse the completed request');
    await fixture.back();
  });

  await t.test('a detailed load failure preserves the exterior and leaves detailed controls unavailable', async () => {
    const { usePreferencesStore: preferences } = await fixture.load('store/preferences/preferencesStore.ts');
    await fixture.select('camaro');
    await act(async () => preferences.setState({ reducedMotion: false }));
    await fixture.paint();
    try {
      const exterior = fixture.renderedAsset();
      const turntable = () => fixture.scene().getObjectByName('browser-audit-turntable');
      assert.equal(turntable()?.userData.spin, false, 'the painted exterior stays steady with motion enabled');
      await fixture.customize();
      await fixture.ready(() => fixture.full.entries.has(full('camaro')));
      assert.equal(turntable()?.userData.spin, false, 'opening Customize does not restart rotation');
      await fixture.settle(full('camaro'), Error('Fixture detailed asset failed'));
      assert.equal(fixture.renderedAsset(), exterior);
      assert.equal(fixture.studio.getState().availableVehicle, null);
      assert.equal(fixture.scene().getObjectByName('loading:Preparing vehicle details'), undefined,
        'a failed detail request stops its loading message');
      await fixture.back();
      assert.equal(fixture.renderedAsset(), exterior);
      assert.equal(fixture.scene().getObjectByName('missing-car'), undefined);
      assert.equal(turntable()?.userData.spin, false, 'Back keeps the retained exterior steady');
    } finally {
      await act(async () => preferences.setState({ reducedMotion: true }));
      await fixture.paint();
    }
  });

  await t.test('a late full response cannot replace another selected vehicle', async () => {
    await fixture.select('supra');
    await fixture.customize();
    await fixture.ready(() => fixture.full.entries.has(full('supra')));
    await fixture.back();
    await fixture.select('ae86');
    const chosen = fixture.renderedAsset();
    assert.equal(chosen?.name, near('ae86'));
    await fixture.settle(full('supra'));
    assert.equal(fixture.renderedAsset(), chosen);
    assert.equal(fleet(fixture)?.userData.model, 'ae86');
    assert.equal(fixture.studio.getState().availableVehicle, null);
  });

  await t.test('rapid selection drops queued old LOD work and ignores obsolete completions', async () => {
    await fixture.select('charger70');
    await fixture.ready(() => fixture.lod.entries.has(near('charger70')));
    await fixture.select('skyline34');
    await fixture.ready(() => fixture.lod.entries.has(near('skyline34')));
    await fixture.select('timecar');
    assertReference(fixture, 'timecar');
    assert.equal(fixture.lod.entries.has(near('timecar')), false, 'two in-flight LOD requests bound concurrency');
    // A second queued selection replaces timecar before a network slot opens.
    await fixture.select('interceptor');
    await fixture.settle(near('charger70'));
    await fixture.ready(() => fixture.lod.entries.has(near('interceptor')));
    assert.equal(fixture.lod.entries.has(near('timecar')), false, 'no request for a queued car the user already left');
    assertReference(fixture, 'interceptor');
    await fixture.settle(near('interceptor'));
    const chosen = fixture.renderedAsset();
    await fixture.settle(near('skyline34'));
    assert.equal(fixture.renderedAsset(), chosen);
    assert.equal(fleet(fixture)?.userData.model, 'interceptor');
    assert.equal(fixture.browse.getState().visibleVehicle, 'interceptor');
  });

  await t.test('an unavailable near LOD keeps the reference without a full fallback', async () => {
    const before = fullRequests(fixture).length;
    await fixture.select('cx30');
    await fixture.ready(() => fixture.lod.entries.has(near('cx30')));
    await fixture.settle(near('cx30'), Error('Fixture near LOD failed'));
    assertReference(fixture, 'cx30');
    assert.equal(fullRequests(fixture).length, before);
    assert.equal(fixture.studio.getState().availableVehicle, null);
    // Move away and fill another request slot to clear the retry scheduling
    // timer; the rejected asset has no remaining interested consumer.
    await fixture.select('enforcer');
    await fixture.ready(() => fixture.lod.entries.has(near('enforcer')));
    await fixture.settle(near('enforcer'));
  });
});

test('a compact chooser loads its only installed tier after the selection settles', async t => {
  const fixture = await vehicleBrowserFixture({ width: 390, height: 844,
    release: { id: 'fixture-release', paths: { [full('brz')]: true } } });
  t.after(() => fixture.close());
  await fixture.render();
  assertReference(fixture, 'brz');
  assert.deepEqual(fixture.trace, [], 'no missing URL or immediate detail request');
  await fixture.ready(() => fixture.full.entries.has(full('brz')));
  assert.deepEqual(fullRequests(fixture), [{ kind: 'full', url: full('brz') }]);
  await fixture.settle(full('brz'));
  assert.equal(fixture.studio.getState().availableVehicle, 'brz');
});

test('full inspection promotes in the same scene and Customize reuses its detailed object', async t => {
  const fixture = await vehicleBrowserFixture();
  t.after(() => fixture.close());
  await fixture.render({ stationary: true });
  await fixture.ready(() => fixture.lod.entries.has(near('brz')));
  await fixture.settle(near('brz'));
  const scene = fixture.scene(), exterior = fixture.renderedAsset();
  await act(async () => fixture.browse.setState({ inspecting: true }));
  await fixture.ready(() => fixture.full.entries.has(full('brz')));
  assert.equal(fixture.renderedAsset(), exterior);
  await fixture.settle(full('brz'));
  const detailed = fixture.renderedAsset();
  assert.equal(detailed?.name, full('brz'));
  assert.equal(fixture.scene(), scene);
  assert.equal(fixture.studio.getState().activeTab, null);
  await act(async () => fixture.browse.setState({ inspecting: false }));
  await fixture.customize();
  assert.equal(fixture.renderedAsset(), detailed);
  assert.equal(fullRequests(fixture).length, 1);
  await fixture.back();
  for (const model of ['camaro', 'ae86']) {
    await fixture.select(model);
    await act(async () => fixture.browse.setState({ inspecting: true }));
    await fixture.ready(() => fixture.full.entries.has(full(model)));
    await fixture.settle(full(model));
    await act(async () => fixture.browse.setState({ inspecting: false }));
  }
  assert.deepEqual([...fixture.full.entries.keys()], [full('camaro'), full('ae86')]);
});

test('a fleet preview fits a turning model and releases the previous GPU resources', async t => {
  const fixture = await vehicleBrowserFixture();
  t.after(() => fixture.close());
  const { stagingTestVehicles } = await fixture.load('vehicles/stagingTestVehicles.ts');
  const ship = stagingTestVehicles.find(craft => craft.id === 'stage-uss-nimitz');
  const plane = stagingTestVehicles.find(craft => craft.id === 'stage-southwest-737');
  fixture.browse.setState({ fleetVehicle: ship });
  await fixture.render({ stationary: true });
  await act(async () => fixture.browse.setState({ fleetVehicle: plane }));
  await fixture.paint();
  assert.deepEqual(fixture.trace, []);
  await act(async () => fixture.browse.setState({ fleetPhase: 'loading' }));
  await fixture.settle(plane.url);
  assert.equal(fixture.browse.getState().fleetPhase, 'ready');
  const frame = fixture.scene().getObjectByName('selection-vehicle-glb').userData.showroomBounds;
  const { bayFrame } = await fixture.load("game/preview/workshopFraming.ts");
  assert.ok(frame.radius <= bayFrame.radius + .001 && frame.halfHeight <= bayFrame.halfHeight + .001);
  assert.equal(frame.centerY, frame.halfHeight);
  assert.equal(fixture.scene().getObjectByName('browser-audit-turntable').userData.spin, false);
  const draw = fixture.lod.entries.get(plane.url).result.scene.children[0];
  let releases = 0;
  const source = fixture.lod.entries.get(plane.url).result.material;
  assert.equal(draw.material, source, 'the scaled plane keeps the installed paint and decals');
  assert.match(source.customProgramCacheKey(), /showroom-rim/);
  for (const asset of [draw.geometry, source, source.map]) asset.addEventListener('dispose', () => releases++);
  await act(async () => fixture.browse.setState({ fleetVehicle: ship, fleetPhase: 'card' }));
  assert.equal(releases, 3);
  assert.doesNotMatch(source.customProgramCacheKey(), /showroom-rim|garage-point-lights/);
  assert.equal(draw.material, source);
  assert.equal(fixture.scene().getObjectByName('selection-vehicle-glb'), undefined);
  assert.deepEqual(fixture.trace, [{ kind: 'lod', url: plane.url }]);
  assert.equal(fixture.loadouts.getState().defaultHero, 'brz');
});

test('a pending optional fleet module keeps references and cannot delay or replace explicit detail', async t => {
  const fixture = await vehicleBrowserFixture({ holdFleetModule: true });
  t.after(() => fixture.close());
  await fixture.render();
  await fixture.ready(() => fixture.fleetModule.requests === 1);
  const scene = fixture.scene();
  assertReference(fixture, 'brz');
  assert.deepEqual(fixture.trace, [], 'a module pending reference needs no vehicle download');
  await fixture.select('ae86');
  assertReference(fixture, 'ae86');
  await fixture.customize();
  await fixture.ready(() => fixture.full.entries.has(full('ae86')));
  assert.deepEqual(fullRequests(fixture), [{ kind: 'full', url: full('ae86') }]);
  await fixture.settle(full('ae86'));
  const detailed = fixture.renderedAsset();
  assert.equal(detailed?.name, full('ae86'), 'explicit detail works before the optional module resolves');
  assert.equal(fixture.studio.getState().availableVehicle, 'ae86');
  await fixture.fleetModule.settle();
  await fixture.back();
  assert.equal(fixture.scene(), scene, 'the canvas scene survives pending module and detail handoffs');
  assert.equal(fixture.renderedAsset(), detailed, 'late module completion cannot downgrade the current detail');
  assert.equal(fixture.trace.length, 1, 'no obsolete BRZ or optional exterior download starts');
  assert.equal(fixture.loadouts.getState().defaultHero, 'brz');
});

test('an optional fleet module failure keeps the reference and full Customize remains available', async t => {
  const fixture = await vehicleBrowserFixture({ holdFleetModule: true });
  t.after(() => fixture.close());
  await fixture.render();
  await fixture.ready(() => fixture.fleetModule.requests === 1);
  const scene = fixture.scene();
  await fixture.fleetModule.settle(Error('Fixture optional fleet module failed'));
  assertReference(fixture, 'brz');
  assert.equal(fixture.scene().getObjectByName('missing-car'), undefined,
    'an optional module failure does not become a full-model error');
  assert.deepEqual(fixture.trace, []);
  await fixture.customize();
  await fixture.ready(() => fixture.full.entries.has(full('brz')));
  await fixture.settle(full('brz'));
  const detailed = fixture.renderedAsset();
  assert.equal(detailed?.name, full('brz'));
  assert.equal(fixture.studio.getState().availableVehicle, 'brz');
  await fixture.back();
  assert.equal(fixture.renderedAsset(), detailed);
  assert.equal(fixture.scene(), scene);
  assert.deepEqual(fixture.trace, [{ kind: 'full', url: full('brz') }]);
});

test('police browsing keeps the exterior until the selected full model arrives', async t => {
  const fixture = await vehicleBrowserFixture();
  t.after(() => fixture.close());
  await fixture.render();
  for (const model of ['enforcer','interceptor']) {
    await fixture.select(model);
    await fixture.ready(() => fixture.lod.entries.has(near(model)));
    await fixture.settle(near(model));
    assert.equal(fixture.renderedAsset()?.name, near(model));
    await fixture.ready(() => fixture.full.entries.has(full(model)));
    assert.equal(fixture.renderedAsset()?.name, near(model));
    await fixture.settle(full(model));
    assert.equal(fixture.renderedAsset()?.name, full(model));
    assert.equal(fixture.browse.getState().visibleVehicle, model);
    const lamps = () => fixture.visible().find(m => m.geometry.attributes.lampState);
    assert.equal(lamps()?.geometry.attributes.lampState.getX(0), 1, 'browsing shows running lights before Customize');
    await act(async () => fixture.browse.setState({ inspecting: true }));
    await fixture.paint();
    assert.equal(lamps()?.geometry.attributes.lampState.getX(0), 1, 'Inspect 3D keeps the lights on');
    await act(async () => fixture.browse.setState({ inspecting: false }));
    await fixture.customize();
    assert.equal(lamps()?.geometry.attributes.lampState.getX(0), 0, 'Customize hands lighting back to diagnostics');
    await fixture.back();
    assert.equal(lamps()?.geometry.attributes.lampState.getX(0), 1, 'Back restores the running lights');
  }
});
