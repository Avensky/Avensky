import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { BufferGeometry, Float32BufferAttribute, Group, Matrix4, Mesh, MeshStandardMaterial, Vector3 } from 'three';
import { createServer } from 'vite';
import { moveBrzGearLever, prepareBrzGearLever } from '../src/vehicles/cockpit/brzGearLever.ts';

let vite, prepareBrzHardware;
before(async () => {
  vite = await createServer({ configFile: false, optimizeDeps: { noDiscovery: true, include: [] },
    server: { middlewareMode: true, hmr: false, ws: false, watch: null }, appType: 'custom', logLevel: 'error' });
  ({ prepareBrzHardware } = await vite.ssrLoadModule('/src/game/preview/brzHardware.ts'));
});
after(async () => { await vite?.close(); });

// Exercise the actual preview partition checks using two public fingerprints
// and dummy triangles for the cap, grip, release button and fixed ledge.
function fixture() {
  const root = new Group(), mesh = new Mesh(new BufferGeometry(), new MeshStandardMaterial());
  mesh.name = 'Mesh117_black1_0'; mesh.material.name = 'black1';
  mesh.rotation.y = Math.PI; mesh.position.z = -.039;
  const position = new Float32BufferAttribute(new Float32Array(9793 * 3), 3);
  position.setXYZ(56, -.002882, .586392, -.284395);
  position.setXYZ(197, -.086615, .534124, -.240677);
  position.setXYZ(198, -.081, .51, -.18);
  position.setXYZ(199, -.081, .53, -.252);
  position.setXYZ(200, -.074, .448, -.244);
  const indices = Array(10719).fill(0);
  indices[30 * 3] = 56; indices[91 * 3] = 197; indices[3525 * 3] = 199;
  indices[3] = 198; indices[4] = 200;
  mesh.geometry.setAttribute('position', position); mesh.geometry.setIndex(indices);
  root.add(mesh);
  return root;
}

function checkLevers(root, installed) {
  const mesh = root.getObjectByName('Mesh117_black1_0'), source = mesh.geometry;
  const preview = prepareBrzHardware(root);
  try {
    assert.equal(root.getObjectByName('brz-parking-brake').geometry.index.count, 102 * 3);
    assert.equal(root.getObjectByName('brz-shift-knob').geometry.index.count, 612 * 3);
  } finally { preview.dispose(); }
  assert.equal(mesh.geometry, source);
  const hardware = prepareBrzHardware(root, { splitLevers: false });
  const player = 'lever-hardware', rig = prepareBrzGearLever(root, player);
  try {
    assert.equal(root.getObjectByName('brz-parking-brake'), undefined);
    assert.equal(root.getObjectByName('brz-shift-knob'), undefined);
    assert.equal(mesh.geometry, source, 'the driver owns the entire original tunnel before first motion');
    const toCar = new Matrix4().copy(root.matrixWorld).invert().multiply(mesh.matrixWorld);
    const vertex = (geometry, i) => new Vector3().fromBufferAttribute(geometry.attributes.position, i).applyMatrix4(toCar);
    const grip = [], cap = [], ledge = [];
    // A vertex can still move in a buffer after a preview split has removed
    // all its triangles. Sample only indices that actually reach the draw.
    for (const i of new Set(source.index.array)) {
      const { x, y, z } = vertex(source, i);
      if (x > .045 && x < .12 && y > .48 && z > .07 && z < .225) grip.push(i);
      if (Math.abs(x) < .04 && y > .51 && z > .18 && z < .275) cap.push(i);
      if (x > .052 && x < .11 && y > .442 && y < .45 && z > .16 && z < .218) ledge.push(i);
    }
    assert.deepEqual([grip.length, cap.length, ledge.length], installed ? [675, 1616, 49] : [3, 1, 1]);
    const hinge = new Vector3(.081, .439, -.099), pivot = new Vector3(.0025, .451, .232);
    const axle = new Vector3(1, 0, 0), forwardAxis = new Vector3(0, 0, 1);
    for (const [left, forward, pull] of [[0, 0, .5], [1, -1, 1], [0, 0, 1], [-1, 1, .35], [0, 0, 0]]) {
      moveBrzGearLever(player, left, forward, pull);
      assert.deepEqual(mesh.geometry.index.array, source.index.array);
      for (const i of grip) {
        const expected = vertex(source, i).sub(hinge).applyAxisAngle(axle, -.37 * pull).add(hinge);
        assert.ok(vertex(mesh.geometry, i).distanceTo(expected) < 1e-6, 'button and grip move together');
      }
      for (const i of cap) {
        const expected = vertex(source, i).sub(pivot).applyAxisAngle(forwardAxis, -.20 * left)
          .applyAxisAngle(axle, .215 * forward).add(pivot);
        assert.ok(vertex(mesh.geometry, i).distanceTo(expected) < 1e-6, 'cap and trim follow the shift');
      }
      for (const i of ledge) assert.ok(vertex(mesh.geometry, i).equals(vertex(source, i)), 'fixed ledge moved');
    }
  } finally { rig.dispose(); hardware.dispose(); }
  assert.equal(mesh.geometry, source);
  assert.equal(moveBrzGearLever(player, 1, 1, 1), undefined);
}

test('driver levers keep the visible preview triangles and leave the tunnel fixed', () => checkLevers(fixture(), false));
test('installed BRZ lever grip, button, shift cap and trim follow the live pivots', {
  skip: !process.env.AVENSKY_BRZ_GLB && 'Set AVENSKY_BRZ_GLB for installed hardware.',
}, async () => {
  const { loadVehicleGeometry } = await import('../scripts/load-vehicle-geometry.mjs');
  const gltf = await loadVehicleGeometry(new Uint8Array(await readFile(process.env.AVENSKY_BRZ_GLB)));
  checkLevers(gltf.scene.getObjectByName('VEHICLE_ROOT'), true);
});
