import assert from 'node:assert/strict';
import test from 'node:test';
import { Color, Mesh, MeshStandardMaterial, ShaderLib } from 'three';
import { createServer } from 'vite';

test('Tied Locs preserves the native face shader and isolates root dye per actor', async () => {
  const vite = await createServer({ server: { middlewareMode: true, hmr: false, ws: false },
    optimizeDeps: { noDiscovery: true, include: [] }, appType: 'custom', logLevel: 'error',
    define: { __STAGING_ASSET_RELEASE__: 'null', __ROOK_DORIAN_ENABLED__: 'true' } });
  try {
    const { prepareTiedLocsFade } = await vite.ssrLoadModule('/src/game/characters/fittedWardrobe/tiedLocsContact.ts');
    const { prepareRookFaceColors } = await vite.ssrLoadModule('/src/game/characters/rookFaceColors.ts');
    const actor = withLocs => {
      const face = new MeshStandardMaterial({ name: 'Rook_SkinFace' });
      const head = new Mesh(undefined, face);
      const makeup = prepareRookFaceColors(head);
      const fade = withLocs && prepareTiedLocsFade(face);
      const shader = { ...ShaderLib.standard, uniforms: {} };
      face.onBeforeCompile(shader, {});
      makeup.dispose();
      head.geometry.dispose();
      face.dispose();
      return { shader, ...fade, key: face.customProgramCacheKey() };
    };
    const a = actor(true), b = actor(true), plain = actor(false);
    assert.equal(a.key, b.key);
    assert.notEqual(a.key, plain.key);
    assert.equal(plain.shader.uniforms.avenskyLocRoot, undefined);
    assert.ok(a.shader.uniforms.rookLipPigment);
    assert.match(a.shader.vertexShader, /vRookFaceBind = position/);
    assert.match(a.shader.vertexShader, /vLocBind = position/);
    const root = a.shader.uniforms.avenskyLocRoot.value, original = root.clone();
    const palette = { roots: '#231633', base: '#7244aa' };
    a.setPalette(palette);
    assert.ok(root.equals(new Color(palette.roots).lerp(new Color(palette.base), .24)));
    assert.ok(b.shader.uniforms.avenskyLocRoot.value.equals(original));
    a.setPalette(palette, true);
    assert.ok(root.equals(original));
    a.setVisible(false);
    assert.equal(a.shader.uniforms.avenskyLocVisible.value, 0);
    assert.equal(b.shader.uniforms.avenskyLocVisible.value, 1);
    const face = new MeshStandardMaterial();
    prepareTiedLocsFade(face, true);
    const shader = { ...ShaderLib.standard, uniforms: {} };
    face.onBeforeCompile(shader, {});
    assert.match(shader.vertexShader, /vec3\(0\., 1\.575, \.016\)/);
    assert.doesNotMatch(shader.fragmentShader, /sampledDiffuseColor\.r/);
    face.dispose();
  } finally {
    await vite.close();
  }
});
