import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { Group, MathUtils, Mesh, MeshStandardMaterial, Ray, Vector3 } from 'three';
import { createServer } from 'vite';
import { cockpitWardrobe } from '../src/game/characters/cockpitWardrobe.ts';
import { brzWheelLift } from '../src/vehicles/cockpit/brzWheelFit.ts';

const { AVENSKY_BRZ_GLB: carPath, AVENSKY_HERO_GLB: heroPath } = process.env;

function compileCloth(mesh) {
  const shader = { uniforms: {}, vertexShader: '#include <begin_vertex>\n#include <skinning_vertex>', fragmentShader: '' };
  mesh.material.onBeforeCompile(shader);
  return shader;
}

test('the seated skirt drape never pulls shoes off the outer footrest', () => {
  const driver = new Group();
  driver.name = 'garage-villager-female';
  function part(name, piece) {
    const mesh = new Mesh(undefined, new MeshStandardMaterial());
    mesh.name = name;
    mesh.userData.clothingPiece = piece;
    mesh.material.name = 'MAT_ClothLower';
    driver.add(mesh);
    return mesh;
  }
  const stock = part('CLOTH_FEET_SHOES'), other = part('fitted-footwear', 'shoes');
  const skirt = part('CLOTH_BOTTOM_SKIRT', 'skirt');
  cockpitWardrobe(driver).sample(new Group(), new Vector3(.36, .75, .25), .14, 1);
  assert.equal(compileCloth(skirt).uniforms.garageLap.value, 1);
  for (const shoe of [stock, other]) assert.equal(compileCloth(shoe).uniforms.garageLap, undefined);
  driver.children.forEach(mesh => { mesh.geometry.dispose(); mesh.material.dispose(); });
});

// SkinnedMesh.raycast cannot see vertex shader displacement. Evaluate the
// installed outfit after skinning with the exact uniforms from the live seat.
function hem(mesh, corrected) {
  const shader = compileCloth(mesh);
  const u = shader.uniforms;
  assert.equal(u.garageLap.value, 1);
  assert.equal(u.garageSleeve.value, 0);
  assert.match(shader.vertexShader, /float drape = garageLap \* smoothstep\(-0.43, -0.20, delta.z\);/);
  assert.match(shader.vertexShader, /lap.y = mix\(lap.y, min\(lap.y, ceiling\), drape\);/);
  const rim = u.garageRim.value, radius = u.garageRadius.value, width = radius + .025;
  return Array.from({ length: mesh.geometry.attributes.position.count }, (_, i) => {
    const p = mesh.getVertexPosition(i, new Vector3()).applyMatrix4(u.garageToCar.value);
    const dx = p.x - rim.x, dz = p.z - rim.z;
    const weight = MathUtils.smoothstep(dz, -.43, -.20);
    // Negative control reproduces the old, prematurely released folds.
    const fade = corrected ? 1 : (1 - MathUtils.smoothstep(dz, .10, .23)) *
      (1 - MathUtils.smoothstep(Math.abs(dx), radius + .06, radius + .18));
    p.y = MathUtils.lerp(p.y, Math.min(p.y, rim.y - radius - .035), weight * fade);
    if (corrected) p.x = MathUtils.lerp(p.x, rim.x + MathUtils.clamp(dx, -width, width), weight * .9);
    return p;
  });
}

function obscures(mesh, points, eye, targets) {
  const index = mesh.geometry.index, hit = new Vector3(), ray = new Ray(eye);
  return targets.some(target => {
    ray.lookAt(target);
    for (let i = 0; i < index.count; i += 3) {
      if (ray.intersectTriangle(points[index.getX(i)], points[index.getX(i + 1)], points[index.getX(i + 2)], false, hit) &&
        eye.distanceToSquared(hit) < eye.distanceToSquared(target)) return true;
    }
    return false;
  });
}

test('installed Vesper hem stays below the BRZ instruments and radio during pedal travel',
  { skip: (!carPath || !heroPath) && 'Set AVENSKY_BRZ_GLB and AVENSKY_HERO_GLB to the installed car and portrait.' }, async () => {
    const { loadVehicleGeometry } = await import('../scripts/load-vehicle-geometry.mjs');
    const vite = await createServer({ server: { middlewareMode: true, hmr: false, ws: false, watch: null },
      optimizeDeps: { noDiscovery: true, include: [] }, appType: 'custom', logLevel: 'error' });
    let hero, seat, lift;
    try {
      const { prepareVillager, applyVillagerLook } = await vite.ssrLoadModule('/src/game/characters/villagerModel.ts');
      const { characterLook } = await vite.ssrLoadModule('/src/game/characters/characterCatalog.ts');
      const { prepareLocalHeroSeat } = await vite.ssrLoadModule('/src/vehicles/drivers/localHeroSeat.ts');
      const { bindBrzWheelLift } = await vite.ssrLoadModule('/src/vehicles/cockpit/brzWheelPosition.ts');
      const load = async path => (await loadVehicleGeometry(new Uint8Array(await readFile(path)))).scene;
      const car = (await load(carPath)).getObjectByName('VEHICLE_ROOT');
      const display = name => {
        const mesh = car.getObjectByName(name), p = mesh.geometry.attributes.position;
        const vertices = Array.from({ length: p.count }, (_, i) => new Vector3().fromBufferAttribute(p, i))
          .filter(v => !name.startsWith('Mesh116') || v.y < .741)
          .map(v => car.worldToLocal(mesh.localToWorld(v)));
        const center = vertices.reduce((sum, v) => sum.add(v), new Vector3()).divideScalar(vertices.length);
        return [center, ...vertices.map(v => v.lerp(center, .06))];
      };
      const gauges = display('Mesh127__Color_A08_5_0'), radio = display('Mesh116__Color_B05_1_0');
      hero = prepareVillager(await load(heroPath), { female: true, animateFace: true });
      applyVillagerLook(hero, characterLook({ id: 'mara-vega', outfit: 'shop-crew' }));
      const parent = new Group(), player = 'brz-gauge-clearance';
      parent.add(hero.root);
      seat = prepareLocalHeroSeat(hero.root, 'brz', undefined, player);
      const eye = new Vector3(...seat.eye);
      lift = bindBrzWheelLift(player);
      lift.update(brzWheelLift(eye.y));
      const cloth = ['CLOTH_BOTTOM_SKIRT', 'CLOTH_UNDER_UNDERSKIRT'].map(name => hero.root.getObjectByName(name));
      const shoe = hero.root.getObjectByName('CLOTH_FEET_SHOES');
      assert.equal(shoe.material.name, 'MAT_ClothLower');
      assert.equal(compileCloth(shoe).uniforms.garageLap, undefined, 'the shoe follows its skinned foot without hem displacement');
      let blockedGauge = false, blockedRadio = false;
      for (const [automatic, throttle, brake] of [[true, 0, 0], [true, 1, 0], [false, 0, 1], [false, .45, 0]]) {
        for (let i = 0; i < 6; i++) seat.update(true, 0, {
          automatic, throttle, brake, gear: 2, speedKph: 4, delta: .05, reducedMotion: false,
        });
        parent.updateMatrixWorld(true);
        for (const mesh of cloth) {
          const before = hem(mesh, false), after = hem(mesh, true);
          blockedGauge ||= obscures(mesh, before, eye, gauges);
          blockedRadio ||= obscures(mesh, before, eye, radio);
          assert(!obscures(mesh, after, eye, gauges), mesh.name + ' obscures the instruments');
          assert(!obscures(mesh, after, eye, radio), mesh.name + ' obscures the radio');
        }
      }
      assert(blockedGauge && blockedRadio, 'the old skirt displacement must reproduce both obstructions');
    } finally {
      seat?.stop(); lift?.dispose(); hero?.dispose(); await vite.close();
    }
  });
