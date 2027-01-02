import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { Group, MathUtils, Mesh, MeshStandardMaterial, PerspectiveCamera, Ray, Vector3 } from 'three';
import { createServer } from 'vite';
import { cockpitWardrobe } from '../src/game/characters/cockpitWardrobe.ts';
import { brzWheelLift } from '../src/vehicles/cockpit/brzWheelFit.ts';

const { AVENSKY_BRZ_GLB: carPath, AVENSKY_HERO_GLB: heroPath } = process.env;

function compileCloth(mesh) {
  const shader = { uniforms: {}, vertexShader: '#include <begin_vertex>\n#include <skinning_vertex>', fragmentShader: '' };
  mesh.material.onBeforeCompile(shader);
  return shader;
}

test('the BRZ knee fit stays on the stock skirt and lining and leaves footwear alone', () => {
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
  const lining = part('CLOTH_UNDER_UNDERSKIRT', 'underskirt'), otherSkirt = part('other-skirt', 'skirt');
  const sample = seat => seat.sample(new Group(), new Vector3(.36, .75, .25), .14, 1);
  const garage = cockpitWardrobe(driver), road = cockpitWardrobe(driver, 'brz');
  const layers = () => [skirt, lining, otherSkirt].map(mesh => compileCloth(mesh).uniforms.garageSkirtLayer.value);
  const tuck = () => [skirt, lining, otherSkirt].map(mesh => compileCloth(mesh).uniforms.garageLiningTuck.value);
  sample(garage);
  assert.deepEqual(layers(), [0, 0, 0]);
  assert.deepEqual(tuck(), [0, 0, 0]);
  sample(road);
  assert.deepEqual(layers(), [1, 2, 0], 'only the two measured BRZ layers use the knee fit');
  assert.equal(compileCloth(skirt).uniforms.garageLap.value, 1);
  for (const shoe of [stock, other]) assert.equal(compileCloth(shoe).uniforms.garageLap, undefined);
  assert.deepEqual(tuck(), [0, 1, 0], 'only the inner skirt gets the extra tuck');
  const group = new Group();
  driver.add(group);
  group.add(skirt);
  group.visible = false;
  sample(road);
  assert.deepEqual(tuck(), [0, 0, 0], 'keep the old drape when the outer skirt is hidden');
  group.visible = true;
  skirt.geometry.setDrawRange(0, 0);
  sample(road);
  assert.deepEqual(tuck(), [0, 0, 0], 'an empty replacement does not cover the petticoat');
  skirt.geometry.setDrawRange(0, Infinity);
  driver.add(skirt);
  group.removeFromParent();
  sample(road);
  assert.deepEqual(tuck(), [0, 1, 0]);
  road.stop();
  assert.equal(compileCloth(skirt).uniforms.garageLap.value, 0);
  sample(garage);
  assert.deepEqual(layers(), [0, 0, 0], 'a later garage pose reuses the ordinary fold');
  assert.deepEqual(tuck(), [0, 0, 0]);
  driver.children.forEach(mesh => { mesh.geometry.dispose(); mesh.material.dispose(); });
});

// This test uses the licensed FR-S model when it is installed in private CI.
// It checks actual mesh placement, not fabricated screenshot pixels or FPS.
test('installed FR-S preserves separate speed and gear LCDs in the seated view',
  { skip: !carPath && 'Set AVENSKY_BRZ_GLB to verify installed instrument geometry.' }, async () => {
    const { loadVehicleGeometry } = await import('../scripts/load-vehicle-geometry.mjs');
    const { scene } = await loadVehicleGeometry(new Uint8Array(await readFile(carPath)));
    const car = scene.getObjectByName('VEHICLE_ROOT');
    assert.ok(car, 'installed vehicle root is available');
    car.updateWorldMatrix(true, true);
    const face = car.getObjectByName('Mesh127__Color_A08_5_0');
    assert.ok(face instanceof Mesh && face.geometry.getAttribute('position').count === 144,
      'only the measured original FR-S face owns the instrument artwork');
    face.geometry.computeBoundingBox();
    const { min, max } = face.geometry.boundingBox;
    assert.ok(Math.abs((max.x - min.x) - .26515) < .005);
    assert.ok(Math.abs((max.y - min.y) - .11723) < .005);
    // LCD pixel coordinates are defined in the same 200x200 authored tach
    // space as the game painter; project through its measured 1024x512 face.
    const tach = { x: 512, y: 234, sx: 2.03, sy: 2.03 * 1.131 };
    const facePoint = (x, y) => {
      const texX = tach.x + (x - 100) * tach.sx;
      const texY = tach.y + (y - 100) * tach.sy;
      assert.ok(texX >= 0 && texX <= 1024 && texY >= 0 && texY <= 512);
      return face.localToWorld(new Vector3(
        min.x + texX / 1024 * (max.x - min.x),
        max.y - texY / 512 * (max.y - min.y),
        (min.z + max.z) / 2,
      ));
    };
    const upper = facePoint(150, 127), lower = facePoint(103, 160);
    // The driver may look down to read the instruments; neither LCD should
    // require moving the cluster, model or original steering-wheel pivot.
    for (const [width, height] of [[844, 390], [1280, 720]]) {
      const camera = new PerspectiveCamera(75, width / height, .05, 100);
      camera.position.copy(car.localToWorld(new Vector3(.36, .988, -.105)));
      camera.lookAt(car.localToWorld(new Vector3(.36, .76, .44)));
      camera.updateMatrixWorld(true);
      const project = point => {
        const ndc = point.clone().project(camera);
        assert.ok(Math.abs(ndc.x) < 1 && Math.abs(ndc.y) < 1,
          `the ${width}x${height} instrument LCD is inside the driver's field of view`);
        return [(ndc.x + 1) * width / 2, (1 - ndc.y) * height / 2];
      };
      const speed = project(lower), gear = project(upper);
      assert.ok(Math.hypot(speed[0] - gear[0], speed[1] - gear[1]) > 3,
        'upper gear and lower speed remain distinct on the physical dashboard');
    }
  });

// SkinnedMesh.raycast cannot see vertex shader displacement. Evaluate the
// installed outfit after skinning with the exact uniforms from the live seat.
function hem(mesh, mode = 'fitted') {
  const shader = compileCloth(mesh);
  const u = shader.uniforms;
  assert.equal(u.garageLap.value, 1);
  assert.equal(u.garageSleeve.value, 0);
  assert.match(shader.vertexShader, /float drape = garageLap \* smoothstep\(-0.43, -0.20, delta.z\);/);
  assert.match(shader.vertexShader, /lap.y = mix\(lap.y, min\(lap.y, ceiling\), drape\);/);
  const layer = u.garageSkirtLayer.value;
  assert.equal(layer, mesh.name === 'CLOTH_BOTTOM_SKIRT' ? 1 : 2);
  assert.match(shader.vertexShader, /ceiling \+= knees \* max\(0.0, height - ceiling\)/);
  assert.equal(u.garageLiningTuck.value, layer === 2 ? 1 : 0);
  assert.ok(shader.vertexShader.includes('garageLiningTuck * 0.007 * knees'));
  assert.ok(shader.vertexShader.includes('vec2(0.018, 0.010) * garageLiningTuck * knees * smoothstep(0.195, 0.235, delta.x)'));
  assert.ok(shader.vertexShader.includes('lap.xz -= drape * liningTuck'));
  const rim = u.garageRim.value, radius = u.garageRadius.value, width = radius + .025;
  return Array.from({ length: mesh.geometry.attributes.position.count }, (_, i) => {
    const p = mesh.getVertexPosition(i, new Vector3()).applyMatrix4(u.garageToCar.value);
    const dx = p.x - rim.x, dz = p.z - rim.z;
    const weight = MathUtils.smoothstep(dz, -.43, -.20);
    // Negative control reproduces the old, prematurely released folds.
    const fade = mode !== 'unrestrained' ? 1 : (1 - MathUtils.smoothstep(dz, .10, .23)) *
      (1 - MathUtils.smoothstep(Math.abs(dx), radius + .06, radius + .18));
    let tuck = 0, ceiling = rim.y - radius - .035, doorWidth = width;
    if (mode === 'fitted') {
      const knees = MathUtils.smoothstep(dz, -.17, -.075) * (1 - MathUtils.smoothstep(dz, .105, .20));
      const height = .510 + .038 * MathUtils.smoothstep(Math.abs(dx), .022, .092)
        + .018 * MathUtils.smoothstep(dx, .062, .137);
      ceiling += knees * Math.max(0, height - ceiling);
      doorWidth = MathUtils.lerp(width, .237, knees);
      const fold = Math.max(0, p.y - ceiling);
      const lining = u.garageLiningTuck.value * knees;
      ceiling += .006 * fold / (.15 + fold) - (layer - 1) * .006 - .007 * lining;
      tuck = weight * lining * MathUtils.smoothstep(dx, .195, .235);
    }
    p.y = MathUtils.lerp(p.y, Math.min(p.y, ceiling), weight * fade);
    if (mode !== 'unrestrained') p.x = MathUtils.lerp(p.x, rim.x + MathUtils.clamp(dx, -width, doorWidth), weight * .9);
    p.x -= .018 * tuck;
    p.z -= .010 * tuck;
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

test('installed Vesper hem covers both calves and clears the BRZ instruments and radio during pedal travel',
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
          const before = hem(mesh, 'unrestrained'), after = hem(mesh);
          blockedGauge ||= obscures(mesh, before, eye, gauges);
          blockedRadio ||= obscures(mesh, before, eye, radio);
          assert(!obscures(mesh, after, eye, gauges), mesh.name + ' obscures the instruments');
          assert(!obscures(mesh, after, eye, radio), mesh.name + ' obscures the radio');
        }
      }
      assert(blockedGauge && blockedRadio, 'the old skirt displacement must reproduce both obstructions');

      // Follow the top two rings of each calf from the driver's eye and
      // from the close-up that revealed the clipping behind the handbrake.
      const skin = hero.root.getObjectByName('BODY_OUTFIT_CUT');
      const { position, skinIndex } = skin.geometry.attributes;
      const calves = { l: [], r: [] };
      for (let i = 0; i < position.count; i++) {
        if (position.getY(i) < .35 || position.getY(i) > .42) continue;
        const side = /^calf_twist_02_([lr])$/.exec(skin.skeleton.bones[skinIndex.getX(i)].name)?.[1];
        if (side) calves[side].push(i);
      }
      const close = new Vector3(-.219, .805, .088);
      const exposed = new Set();
      let peak = 0;
      for (const height of [0, brzWheelLift(eye.y, -25), brzWheelLift(eye.y), brzWheelLift(eye.y, 25)]) {
        lift.update(height);
        // Settle on the gas, pull the handbrake, then catch the feet in
        // transit to the brake and on the way back off the clutch.
        for (const [frames, throttle, brake, handbrake] of [
          [40, .57, 0, 0], [24, 0, 0, 1], [42, 1, 0, 0], [4, 0, 1, 0], [20, 0, 1, 0], [32, .5, 0, 0],
        ]) {
          for (let i = 0; i < frames; i++) seat.update(true, 0, {
            gear: 3, speedKph: 45, automatic: true, delta: 1/60, reducedMotion: false, throttle, brake, handbrake,
          });
          parent.updateMatrixWorld(true);
          const fitted = cloth.map(mesh => hem(mesh));
          const flat = !height && cloth.map(mesh => hem(mesh, 'flat'));
          for (const [k, mesh] of cloth.entries()) {
            assert(!obscures(mesh, fitted[k], eye, gauges) && !obscures(mesh, fitted[k], eye, radio));
          }
          for (const [side, ids] of Object.entries(calves)) {
            assert.ok(ids.length >= 30, 'sample both upper calf rings');
            for (const id of ids) {
              const target = skin.getVertexPosition(id, new Vector3()).applyMatrix4(skin.matrixWorld);
              peak = Math.max(peak, target.y);
              if (target.y < .45) continue;
              for (const view of [eye, close]) {
                const covered = layers => cloth.some((mesh, k) => obscures(mesh, layers[k], view, [target]));
                if (flat && !covered(flat)) exposed.add(side);
                assert.ok(covered(fitted), side + ' calf exposed at wheel lift ' + height + ' and frame ' + frames);
              }
            }
          }
        }
      }
      assert.ok(peak > .55, 'the left leg rises as the shoe clears the clutch');
      assert.deepEqual(exposed, new Set(['l', 'r']), 'the old flat fold must expose both calves');
    } finally {
      seat?.stop(); lift?.dispose(); hero?.dispose(); await vite.close();
    }
  });
