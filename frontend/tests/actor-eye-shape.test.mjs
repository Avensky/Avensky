import assert from 'node:assert/strict';
import test from 'node:test';
import { BufferGeometry, Float32BufferAttribute, Group, MeshStandardMaterial, SkinnedMesh } from 'three';
import { createServer } from 'vite';
let vite, prepareActorEyeShape;
test.before(async () => {
  vite = await createServer({ configFile: false, server: { middlewareMode: true, hmr: false, ws: false }, optimizeDeps: { noDiscovery:true }, appType: 'custom', logLevel: 'error' });
  ({ prepareActorEyeShape } = await vite.ssrLoadModule('/src/game/characters/actorEyeShape.ts'));
});
test.after(async () => { await vite.close(); });

test('lid shapes fit the head and lashes on both rigs, preserve every closure and release shared geometry', () => {
  for (const native of [true, false]) {
    const y = native ? 1.6688 : 1.5583, z = native ? .1323 : .0895;
    const attr = values => new Float32BufferAttribute(values, 3);
    const source = new BufferGeometry().setAttribute('position', attr([.028, y, z, -.028, y, z]));
    source.morphTargetsRelative = true;
    source.morphAttributes.position = [attr([0,-.006,0, 0,0,0]), attr([0,0,0, 0,-.006,0]), attr([0,-.006,0, 0,-.006,0])];
    source.morphAttributes.normal = source.morphAttributes.position.map(a=>a.clone());
    const dict = native ? {eyeBlinkLeft:0,eyeBlinkRight:1} : {blinkLeft:0,blinkRight:1,blink:2};
    const make = () => {
      const root = new Group();
      if (native) root.userData.rookFaceFit = { x:.028, y, z, radius:.0066, lip:1.60 };
      const parts = (native ? ['Rook_SkinFace','Rook_Lashes','Rook_Iris','Rook_Cornea'] : ['MAT_SkinFace','MAT_LashBrow','MAT_Details','MAT_Cornea'])
        .map(name => {const m = new SkinnedMesh(source,new MeshStandardMaterial({name}));m.morphTargetDictionary = dict;root.add(m);return m;});
      return {parts, shapes: prepareActorEyeShape(root,!native)};
    };
    const a=make(), b=make();a.parts[0].morphTargetInfluences[0]=.38;
    for (const shape of ['round','hooded']) {
      a.shapes.apply(shape); b.shapes.apply(shape);
      for (const [j,mesh] of a.parts.entries()) {
        if(j>1){assert.equal(mesh.geometry,source);continue;}
        assert.equal(mesh.geometry,b.parts[j].geometry);
        for (const kind of ['position','normal']) {
          const targets=mesh.geometry.morphAttributes[kind], rest=targets.at(-1);
          for (const side of [0,1]) {
            assert.ok(rest.getY(side)*(shape==='round'?1:-1)>.0008);
            assert.ok(Math.abs(rest.getY(side)+targets[side].getY(side)-source.morphAttributes[kind][side].getY(side))<1e-8);
            assert.equal(targets[1-side].getY(side),0);
            if(!native)assert.ok(Math.abs(rest.getY(side)+targets[2].getY(side)-source.morphAttributes[kind][2].getY(side))<1e-8);
          }
        }
      }
      assert.equal(a.parts[0].morphTargetInfluences[0],.38);
      assert.equal(b.parts[0].morphTargetInfluences[0],0);
    }
    a.shapes.apply('original'); assert.equal(a.parts[0].geometry,source); assert.equal(a.parts[0].morphTargetInfluences.length,3);
    assert.notEqual(b.parts[0].geometry,source); b.shapes.dispose(); a.shapes.dispose();
    for (const actor of [a,b]) for(const mesh of actor.parts)mesh.material.dispose();
    source.dispose();
  }
});
