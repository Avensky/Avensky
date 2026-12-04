import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { BufferGeometry, Float32BufferAttribute, Group, Mesh, MeshStandardMaterial, PlaneGeometry, Quaternion, Triangle, Vector3 } from 'three';
import { createServer } from 'vite';
import { bindWindshieldSurface, getWindshieldSurface, windshieldWiperPass } from '../src/effects/windshieldSurface.ts';

let vite, prepareBrzHardware;
before(async () => {
  vite = await createServer({ configFile: false, optimizeDeps: { noDiscovery: true, include: [] },
    server: { middlewareMode: true, hmr: false, ws: false, watch: null }, appType: 'custom', logLevel: 'error' });
  ({ prepareBrzHardware } = await vite.ssrLoadModule('/src/game/preview/brzHardware.ts'));
});
after(async () => { await vite?.close(); });

function syntheticRig() {
  // Only the public partition fingerprints are reproduced; these dummy
  // triangles are not an extract of the vehicle's private geometry.
  const positions = new Float32Array(15 * 3);
  positions.set([.494293, .831712, -.817978], 0);
  positions.set([-.647384, .782647, -.976575], 14 * 3);
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  const indices = Array.from({ length: 1371 }, (_, index) => index % 15);
  indices[0] = 0; indices[18] = 14;
  geometry.setIndex(indices);
  const source = new Mesh(geometry, new MeshStandardMaterial());
  source.name = 'WINDSHIELD_WIPERS'; source.material.name = 'black1';
  source.rotation.y = Math.PI; source.position.z = -.039;
  const glass = new Mesh(new PlaneGeometry(1.5, .8));
  glass.name = 'WINDSHIELD'; glass.rotation.x = -.5;
  const root = new Group();
  root.position.set(19, 3, -21); root.rotation.set(.1, .7, -.03); root.scale.setScalar(1.2);
  root.add(source, glass);
  return { root, source };
}

test('independent physical spindle axes and rain clearing follow the same normalized cycle under a moving vehicle', () => {
  const { root, source } = syntheticRig();
  const original = source.geometry, children = root.children.slice();
  const hardware = prepareBrzHardware(root);
  assert.equal(typeof hardware.wipers, 'function');
  const pivots = ['left', 'right'].map(side => root.getObjectByName(`brz-wiper-${side}-pivot`));
  const axes = pivots.map(pivot => new Vector3(...pivot.userData.windshieldWiper.axis));
  assert(axes[0].angleTo(axes[1]) > .1, 'the two parts of the curved glass need distinct spindle inclinations');
  const release = bindWindshieldSurface('wiper-spindle-fixture', root, true);
  const { wipers } = getWindshieldSurface('wiper-spindle-fixture');
  assert(wipers);
  try {
    const rest = pivots.map(pivot => ({ position: pivot.position.clone(), child: pivot.children[0],
      contact: pivot.children[0].worldToLocal(root.localToWorld(new Vector3(...pivot.userData.windshieldWiper.near)
        .lerp(new Vector3(...pivot.userData.windshieldWiper.far), .5).add(pivot.position))) }));
    for (const pass of [0, .25, .5, .75, 1, .75, .25, 0]) {
      root.position.x += 3; root.rotation.y += .2;
      hardware.wipers(pass); root.updateWorldMatrix(true, true);
      pivots.forEach((pivot, side) => {
        assert(pivot.position.equals(rest[side].position), 'the fixed physical spindle does not slide to enlarge the swept area');
        const contact = root.worldToLocal(rest[side].child.localToWorld(rest[side].contact.clone()));
        const cleared = windshieldWiperPass(wipers[side], contact);
        assert(cleared !== null && Math.abs(cleared - pass) < 1e-8,
          'the visible rubber and wet-history lookup agree during outbound and return passes');
      });
    }
    for (const pivot of pivots) assert(pivot.quaternion.angleTo(new Quaternion()) < 1e-8, 'a complete cycle returns to the authored park');
  } finally {
    release(); hardware.dispose();
    assert.equal(source.geometry, original, 'teardown restores the original cached geometry');
    assert.deepEqual(root.children, children);
  }
});

const actualModel = process.env.AVENSKY_BRZ_GLB;
test('installed BRZ: native rubber stays near the curved glass throughout the sweep and clears its actual path',
  { skip: !actualModel && 'Set AVENSKY_BRZ_GLB to the installed full BRZ for the actual-geometry check.' }, async () => {
    const { loadVehicleGeometry } = await import('../scripts/load-vehicle-geometry.mjs');
    const { scene } = await loadVehicleGeometry(new Uint8Array(await fs.readFile(actualModel)));
    const root = scene.getObjectByName('VEHICLE_ROOT'); assert(root);
    root.position.set(19, 3, -21); root.rotation.set(.1, .7, -.03); root.scale.setScalar(1.2);
    root.updateWorldMatrix(true, true);
    const glass = root.getObjectByName('WINDSHIELD'), source = root.getObjectByName('WINDSHIELD_WIPERS');
    const original = source.geometry, originalGlass = glass.geometry, children = root.children.slice();
    const glassPosition = glass.geometry.getAttribute('position'), glassIndex = glass.geometry.index;
    const triangles = Array.from({ length: glassIndex.count / 3 }, (_, index) => new Triangle(...[0, 1, 2].map(offset =>
      root.worldToLocal(glass.localToWorld(new Vector3().fromBufferAttribute(glassPosition, glassIndex.getX(index * 3 + offset)))))));
    // End vertices of the native rubber, independent of rig metadata. The
    // split retains their source coordinates while remapping vertex indices.
    const sourcePosition = source.geometry.getAttribute('position');
    const endpoints = [[1327, 1309], [1237, 1219]].map(pair => pair.map(index => new Vector3().fromBufferAttribute(sourcePosition, index)));
    const hardware = prepareBrzHardware(root); assert(hardware.wipers);
    const release = bindWindshieldSurface('installed-wiper-contact', root, true);
    const { wipers } = getWindshieldSurface('installed-wiper-contact'); assert(wipers);
    const closest = new Vector3();
    const nearest = point => {
      let distance = Infinity;
      for (const triangle of triangles) distance = Math.min(distance, triangle.closestPointToPoint(point, closest).distanceTo(point));
      return distance;
    };
    try {
      for (const [side, name] of ['left', 'right'].entries()) {
        const pivot = root.getObjectByName(`brz-wiper-${name}-pivot`), rubber = pivot.children[0];
        const positions = rubber.geometry.getAttribute('position');
        for (const endpoint of endpoints[side]) {
          assert(Array.from({ length: positions.count }, (_, index) => new Vector3().fromBufferAttribute(positions, index))
            .some(point => point.distanceTo(endpoint) < 1e-8), 'contact references belong to the actual moving rubber');
        }
        let maximum = 0, total = 0, peak = 0, samples = 0;
        for (let phase = 0; phase <= 40; phase++) {
          const pass = phase / 40;
          hardware.wipers(pass); root.updateWorldMatrix(true, true);
          for (let segment = 0; segment <= 10; segment++) {
            const contact = root.worldToLocal(rubber.localToWorld(endpoints[side][0].clone().lerp(endpoints[side][1], segment / 10)));
            const distance = nearest(contact);
            maximum = Math.max(maximum, distance); total += distance; samples++;
            if (phase === 40) peak = Math.max(peak, distance);
            const cleared = windshieldWiperPass(wipers[side], contact);
            assert(cleared !== null && Math.abs(cleared - pass) < 5e-6,
              `${name} native rubber at ${pass} uses the same normalized clearing history`);
          }
        }
        // The rest pose has up to 31 mm authored cowl clearance. At upper
        // center, the passenger path crosses the glass's small mirror cutout.
        // Bound distance to the real triangles, including these edge regions.
        assert(maximum < (side === 0 ? .027 : .045), `${name} maximum glass distance: ${maximum} m`);
        assert(total / samples < .008, `${name} mean glass distance: ${total / samples} m`);
        assert(peak < (side === 0 ? .02 : .045), `${name} peak no longer lifts 10–17 cm away: ${peak} m`);
      }
      hardware.wipers(1); root.updateWorldMatrix(true, true);
      const driverRubber = root.getObjectByName('brz-wiper-left-pivot').children[0];
      const tip = root.worldToLocal(driverRubber.localToWorld(endpoints[0][1].clone()));
      assert(tip.x > .5 && tip.z < .22, 'driver blade reaches the A-pillar region without extending across the trim');
      const passengerRubber = root.getObjectByName('brz-wiper-right-pivot').children[0];
      const passengerTip = root.worldToLocal(passengerRubber.localToWorld(endpoints[1][1].clone()));
      assert(passengerTip.z > .14, 'the longer passenger reach stops before the upper windshield border');
      hardware.wipers(0);
      for (const name of ['left', 'right']) assert(root.getObjectByName(`brz-wiper-${name}-pivot`).quaternion.angleTo(new Quaternion()) < 1e-8);
    } finally {
      release(); hardware.dispose();
      assert.equal(source.geometry, original); assert.equal(glass.geometry, originalGlass);
      assert.deepEqual(root.children, children);
    }
  });
