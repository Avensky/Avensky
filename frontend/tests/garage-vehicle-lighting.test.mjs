import test from 'node:test';
import assert from 'node:assert/strict';
import { BoxGeometry, Group, Mesh, MeshPhysicalMaterial, MeshStandardMaterial } from 'three';
import { prepareVehicleVisual } from '../src/vehicles/tools/vehicleMaterials.ts';
import { prepareGaragePointLights } from '../src/game/preview/garagePointLights.ts';
import { prepareGarageDashboard } from '../src/game/preview/garageDashboard.ts';
import { garagePaintedFinish } from '../src/game/preview/garagePaintedFinish.ts';

function shader() {
  return { uniforms: {}, vertexShader: '#include <project_vertex>',
    fragmentShader: '#include <alphatest_fragment>\n#include <emissivemap_fragment>\n#include <lights_fragment_begin>\n#include <lights_fragment_maps>' };
}

test('owned vehicle materials reuse bounded garage lights without changing paint or adding actor brightness', () => {
  const source = new Group(), geometry = new BoxGeometry();
  const body = new MeshPhysicalMaterial({ color: '#c7c0ab', roughness: .44, metalness: .42, clearcoat: .2 });
  const dash = new MeshStandardMaterial({ color: '#141a1f' });
  body.name = 'body'; dash.name = 'dashboard';
  source.add(new Mesh(geometry, body), new Mesh(geometry, dash));
  const prepared = prepareVehicleVisual(source, 'brz');
  const material = prepared.root.children[0].material;
  // Parked models attach this before the shared light shader.
  material.onBeforeCompile = garagePaintedFinish;
  const dashboard = prepareGarageDashboard(prepared.root, { kind: 'wheel', rim: [0, .3, 0] });
  const values = [material.color.toArray(), material.roughness, material.metalness, material.clearcoat];
  const bodySourceKey = body.customProgramCacheKey(), dashSourceKey = dash.customProgramCacheKey();
  try {
    prepareGaragePointLights(prepared.root);
    const painted = shader(); material.onBeforeCompile(painted);
    assert.match(painted.fragmentShader, /dot\(offset, offset\) >= lamp\.distance \* lamp\.distance/);
    assert.match(painted.fragmentShader, /diffuseColor\.rgb \* vec3\(\.31, \.28, \.24\)/);
    assert.match(painted.fragmentShader, /#elif \( NUM_POINT_LIGHTS > 0 \)/, 'shadowed lights retain the standard path');
    assert.doesNotMatch(painted.fragmentShader, /iblIrradiance \*= 184|radiance \*= 20/, 'car mode cannot acquire character-only brightness');
    assert.deepEqual([material.color.toArray(), material.roughness, material.metalness, material.clearcoat], values);

    const cluster = prepared.root.children[1].material, lit = shader();
    cluster.onBeforeCompile(lit);
    assert.match(lit.vertexShader, /garageDashToCar/);
    assert.match(lit.fragmentShader, /garageDashGain/);
    assert.match(cluster.customProgramCacheKey(), /garage-dashboard-v1\|garage-point-lights-room$/);
    dashboard.setActive(true); dashboard.update();
    assert.equal(lit.uniforms.garageDashGain.value, 1);
    dashboard.setActive(false);
    assert.equal(lit.uniforms.garageDashGain.value, 0);

    const existingHook = material.onBeforeCompile, existingKey = material.customProgramCacheKey();
    prepareGaragePointLights(prepared.root);
    assert.equal(material.onBeforeCompile, existingHook, 'reapplying cannot stack shader hooks');
    assert.equal(material.customProgramCacheKey(), existingKey);
    assert.equal(body.customProgramCacheKey(), bodySourceKey, 'cached source materials remain untouched');
    assert.equal(dash.customProgramCacheKey(), dashSourceKey);
    assert.equal(prepared.root.children[0].geometry, geometry, 'geometry is not simplified or copied');
  } finally {
    dashboard.dispose(); prepared.dispose(); geometry.dispose(); body.dispose(); dash.dispose();
  }
});
