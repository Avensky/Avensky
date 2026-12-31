import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'vite';
import { BoxGeometry, Group, Mesh, MeshStandardMaterial } from 'three';

test('fleet browsing preserves source geometry, account paint and platform framing without interaction rigs', async () => {
  const vite = await createServer({ configFile: false, appType: 'custom', logLevel: 'error',
    optimizeDeps: { noDiscovery: true, include: [] }, server: { middlewareMode: true, hmr: false, ws: false } });
  const geometry = new BoxGeometry(2, 1.25, 4.2);
  const source = new Group(), paint = new MeshStandardMaterial({ color: '#d8b034' }), trim = new MeshStandardMaterial({ color: '#272727' });
  paint.name = 'paint'; trim.name = 'trim';
  const body = new Mesh(geometry, paint); body.name = 'paint'; body.position.set(.2, .625, -.15);
  const molding = new Mesh(geometry, trim); molding.name = 'trim'; molding.position.copy(body.position); source.add(body, molding);
  try {
    const { prepareGarageFleetVehicle } = await vite.ssrLoadModule('/src/game/preview/prepareGarageFleetVehicle.ts');
    const { fleetVehicleLayout } = await vite.ssrLoadModule('/src/game/preview/fleetVehicleLayout.ts');
    const { fitPreviewToPlatform } = await vite.ssrLoadModule('/src/game/preview/previewPlacement.ts');
    const prepared = prepareGarageFleetVehicle(source);
    const instance = prepared.root.getObjectByName('paint'), original = paint.color.getHexString();
    let sourceDisposals = 0, ownedDisposals = 0;
    geometry.addEventListener('dispose', () => sourceDisposals++);
    paint.addEventListener('dispose', () => sourceDisposals++);
    instance.material.addEventListener('dispose', () => ownedDisposals++);
    assert.equal(instance.geometry, geometry, 'tier promotion never copies the GPU vertex data');
    assert.notEqual(instance.material, paint);
    assert.match(instance.material.customProgramCacheKey(), /garage-point-lights-room\|twill-1$/);
    const desired = { body: '#9a1943', finish: 'matte', metallic: .2, seats: 'factory', skin: 'factory' };
    prepared.paint(desired);
    assert.equal(instance.material.color.getHexString(), '9a1943');
    assert.equal(instance.material.roughness, .82);
    assert.equal(prepared.root.getObjectByName('trim').material.color.getHexString(), '272727');
    assert.equal(paint.color.getHexString(), original, 'cached traffic/seed material is unchanged');
    prepared.paint({ ...desired, body: 'factory' });
    assert.equal(instance.material.color.getHexString(), original);

    const platform = [7.7, 7.7], layout = fleetVehicleLayout(source, 'brz', platform);
    const expected = fitPreviewToPlatform({ bounds: layout.bounds, support: layout.bounds, centering: layout.bounds, marine: false }, platform);
    assert.deepEqual(layout.display, expected, 'the full-preview scale rule also owns fleet browsing');
    assert(Math.abs(layout.bounds.min.y * layout.display.scale + layout.display.position[1]) < 1e-8);
    assert(Math.abs(layout.showroomBounds.centerY - .625 * layout.display.scale) < 1e-7);
    assert(layout.driver.position[0] > layout.bounds.max.x * layout.display.scale + layout.display.position[0], 'driver stands outside the BRZ body');
    assert.deepEqual(Object.keys(layout.driver).sort(), ['model', 'position', 'scale', 'yaw']);
    assert.equal(layout.driver.model, 'brz');
    assert.equal(prepared.root.getObjectByName('garage-cockpit-camera'), undefined);
    const second = fleetVehicleLayout(source, 'brz', [8, 8]);
    assert.equal(second.bounds, layout.bounds, 'reframing reuses the measured source box');
    assert.notEqual(second.display.scale, layout.display.scale);
    prepared.dispose();
    assert.equal(ownedDisposals, 1);
    assert.equal(sourceDisposals, 0, 'preview cleanup retains shared geometry and materials');
  } finally {
    geometry.dispose(); paint.dispose(); trim.dispose(); await vite.close();
  }
});

test('the tank browse stage centers its hull rather than its protruding gun', async () => {
  const vite = await createServer({ configFile: false, appType: 'custom', logLevel: 'error',
    optimizeDeps: { noDiscovery: true, include: [] }, server: { middlewareMode: true, hmr: false, ws: false } });
  const source = new Group(), material = new MeshStandardMaterial();
  const hull = new Mesh(new BoxGeometry(2.8, 1.7, 5.6), material); hull.name = 'trim'; hull.position.y = .85;
  const cannon = new Mesh(new BoxGeometry(.2, .2, 4), material); cannon.name = 'cannon'; cannon.position.set(0, 2, 3);
  source.add(hull, cannon);
  try {
    const { fleetVehicleLayout } = await vite.ssrLoadModule('/src/game/preview/fleetVehicleLayout.ts');
    const layout = fleetVehicleLayout(source, 'tank', [7.7, 7.7]);
    assert(Math.abs(layout.display.position[2]) < 1e-8, 'cannon overhang cannot move the tank hull off center');
    assert(layout.showroomBounds.radius > 5 * layout.display.scale, 'framing still contains the whole gun');
    assert(layout.driver.position.every(Number.isFinite));
    assert.equal(layout.driver.cockpit, undefined);
  } finally {
    hull.geometry.dispose(); cannon.geometry.dispose(); material.dispose(); await vite.close();
  }
});

test('a late preview cleanup cannot clear the currently painted exterior, even for the same vehicle', async () => {
  const vite = await createServer({ configFile: false, appType: 'custom', logLevel: 'error',
    optimizeDeps: { noDiscovery: true, include: [] }, server: { middlewareMode: true, hmr: false, ws: false } });
  try {
    const { useVehicleBrowsePreview, publishVehicleBrowsePreview } = await vite.ssrLoadModule('/src/game/preview/vehicleBrowsePreviewStore.ts');
    assert.equal(useVehicleBrowsePreview.getState().visibleVehicle, null);
    const previous = publishVehicleBrowsePreview('brz');
    const current = publishVehicleBrowsePreview('brz');
    previous();
    assert.equal(useVehicleBrowsePreview.getState().visibleVehicle, 'brz');
    const changed = publishVehicleBrowsePreview('ae86');
    current();
    assert.equal(useVehicleBrowsePreview.getState().visibleVehicle, 'ae86');
    changed();
    assert.equal(useVehicleBrowsePreview.getState().visibleVehicle, null);
  } finally {
    await vite.close();
  }
});
