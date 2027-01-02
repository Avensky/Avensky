import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { createServer } from 'vite';

const catalog = JSON.parse(await readFile(new URL('../../packages/wardrobe-catalog/swimwear-exports.json', import.meta.url)));
const base = { id: 'mara-vega', outfit: 'dockwear' };
const top = 'vesper-swim-11-top', bottom = 'vesper-swim-15-bottom';
const preview = { ...base, removedClothing: ['top', 'corset', 'skirt'], bra: true };

test('Vesper can mix separately fitted foundations and retain the selection and dyes under outerwear', async () => {
  const vite = await createServer({ server: { middlewareMode: true, hmr: false, ws: false }, optimizeDeps: { noDiscovery: true }, logLevel: 'error' });
  try {
    const { setWardrobeGarment, setWardrobeRemoval } = await vite.ssrLoadModule('/src/game/characters/wardrobeGarments.ts');
    const { characterLook } = await vite.ssrLoadModule('/src/game/characters/characterCatalog.ts');
    const { clothingColors, clothingColorKey, wornClothing, withClothingColors } = await vite.ssrLoadModule('/src/game/characters/clothingPieces.ts');
    const { publicHubCharacter } = await vite.ssrLoadModule('/src/game/hub/hubCharacters.ts');
    const both = setWardrobeGarment(setWardrobeGarment(preview, 'bra', top), 'briefs', bottom);
    assert.deepEqual(both.garments, { bra: top, briefs: bottom });
    assert.deepEqual(wornClothing(both).filter(piece => ['bra', 'briefs'].includes(piece)).sort(), ['bra', 'briefs']);
    const dyed = withClothingColors(withClothingColors(both, 'bra', { color: '#543489' }), 'briefs', { color: '#201f26' });
    assert.deepEqual(dyed.appearance.item_colors, { [top + ':bra']: { color: '#543489' }, [bottom + ':briefs']: { color: '#201f26' } });
    const covered = setWardrobeGarment(setWardrobeGarment(dyed, 'top', 'top-03'), 'pants', 'pants-01');
    assert.deepEqual(covered.garments, { bra: top, briefs: bottom, pants: 'pants-01', top: 'top-03' });
    assert(!wornClothing(covered).some(piece => ['bra', 'briefs'].includes(piece)));
    const restored = setWardrobeRemoval(setWardrobeRemoval(covered, 'top', true), 'skirt', true);
    assert.equal(clothingColors(characterLook(restored), 'bra').color, '#543489');
    assert.equal(publicHubCharacter(JSON.parse(JSON.stringify(restored))), true);
    assert.equal(publicHubCharacter({ ...restored, garments: { bra: bottom } }), false);
    assert.equal(publicHubCharacter({ ...restored, garments: { bra: top }, appearance: { ...restored.appearance, item_colors: { [bottom + ':bra']: { color: '#201f26' } } } }), false);
    assert.equal(setWardrobeGarment(both, 'briefs', top), both);
    const stockTop = setWardrobeGarment(dyed, 'bra');
    assert.equal(stockTop.garments.briefs, bottom);
    assert.equal(clothingColorKey(stockTop, 'bra'), 'underwear:bra');
    assert.equal(clothingColors(characterLook(stockTop), 'bra'), undefined);
    assert.equal(clothingColorKey(preview, 'briefs'), 'underwear:briefs');
    assert.equal(setWardrobeGarment({ id: 'jules-okafor', outfit: 'race-crew' }, 'bra', top).garments, undefined);
    assert.equal(catalog.filter(item => item.slot === 'dress').length, 1);
    assert.equal(catalog.filter(item => item.slot === 'skirt').length, 1);
  } finally {
    await vite.close();
  }
});

test('private swimwear exports bind, draw independently, reset their fabric dyes and replace the built-in cut', {
  skip: !(process.env.VESPER_SWIM_MODELS && process.env.VESPER_ACTOR && process.env.VESPER_BODY) && 'Supply the private fit directory, actor and body donor',
}, async () => {
  const { join } = await import('node:path');
  const { clone } = await import('three/addons/utils/SkeletonUtils.js');
  const { loadWardrobeGeometry } = await import('../scripts/load-wardrobe-geometry.mjs');
  const load = async path => loadWardrobeGeometry(await readFile(path));
  const [actor, donor] = await Promise.all([load(process.env.VESPER_ACTOR), load(process.env.VESPER_BODY)]);
  const vite = await createServer({ server: { middlewareMode: true, hmr: false, ws: false }, optimizeDeps: { noDiscovery: true }, logLevel: 'error' });
  try {
    const { prepareWardrobeGarments, hasBindableWardrobeGarment } = await vite.ssrLoadModule('/src/game/characters/wardrobeGarmentFit.ts');
    const { characterLook } = await vite.ssrLoadModule('/src/game/characters/characterCatalog.ts');
    const { getWardrobeActorBody } = await vite.ssrLoadModule('/src/game/characters/wardrobeBody.ts');
    const { withClothingColors } = await vite.ssrLoadModule('/src/game/characters/clothingPieces.ts');
    for (let i = 1; i <= 15; i++) {
      const stem = 'vesper-swim-' + String(i).padStart(2, '0') + '-';
      const items = catalog.filter(item => item.id.startsWith(stem));
      const outfit = { ...base, garments: Object.fromEntries(items.map(item => [item.slot, item.id])),
        removedClothing: i === 2 ? [] : i === 3 ? ['top', 'corset'] : ['top', 'corset', 'skirt'], bra: true };
      const root = clone(actor);
      const skeleton = getWardrobeActorBody(root).skeleton;
      const sources = await Promise.all(items.map(async item => {
        const scene = await load(join(process.env.VESPER_SWIM_MODELS, item.id + '.glb'));
        assert(hasBindableWardrobeGarment({ item, scene }, skeleton), item.id);
        return { item, scene };
      }));
      const skinMaterial = getWardrobeActorBody(root).material;
      const originalCompile = skinMaterial.onBeforeCompile, originalKey = skinMaterial.customProgramCacheKey;
      const fitted = prepareWardrobeGarments(root, sources, donor.getObjectByName('BODY_WARDROBE'), undefined, outfit.removedClothing);
      try {
        fitted.apply(characterLook(outfit));
        assert(root.getObjectByName('fitting-room-body')?.visible, stem + ' missing full donor');
        const pointed = [4, 9, 11, 12, 13, 14, 15].includes(i);
        assert.equal(skinMaterial.onBeforeCompile !== originalCompile, pointed, stem + ' skin shading scope');
        assert(!root.getObjectByName('wardrobe-underwear-briefs'), stem + ' duplicate briefs');
        assert(!root.getObjectByName('wardrobe-underwear-bra'), stem + ' duplicate bra');
        for (const item of items) {
          const group = root.getObjectByName('wardrobe-' + item.id);
          assert(group?.visible, item.id + ' hidden');
          const dyed = withClothingColors(outfit, item.piece, { color: '#734da0' });
          let primitiveCount = 0;
          const materials = [];
          group.traverse(mesh => {
            if (!mesh.isMesh) return;
            primitiveCount++;
            assert.equal(mesh.skeleton, skeleton, 'piece must animate on the actor skeleton');
            for (const material of [mesh.material].flat()) {
              if ((material.userData.tintChannel ?? 'fabric') === 'fabric') materials.push([material, material.color.getHexString()]);
            }
          });
          assert(primitiveCount && materials.length, item.id + ' has no bound fabric');
          fitted.apply(characterLook(dyed));
          for (const [m] of materials) assert.equal(m.color.getHexString(), '734da0');
          fitted.apply(characterLook(outfit));
          for (const [m, color] of materials) assert.equal(m.color.getHexString(), color);
        }
      } finally {
        fitted.dispose();
        assert.equal(skinMaterial.onBeforeCompile, originalCompile);
        assert.equal(skinMaterial.customProgramCacheKey, originalKey);
        assert(!root.getObjectByName('fitting-room-garments'));
      }
    }
  } finally {
    await vite.close();
  }
});

test('the wrap clears mixed briefs without closing the slit or changing either garment topology', {
  skip: !process.env.VESPER_SWIM_MODELS && 'Supply the private fit directory',
}, async () => {
  const { join } = await import('node:path');
  const { Matrix4 } = await import('three');
  const { loadWardrobeGeometry } = await import('../scripts/load-wardrobe-geometry.mjs');
  const load = async id => loadWardrobeGeometry(await readFile(join(process.env.VESPER_SWIM_MODELS, id + '.glb')));
  const sourceWrap = await load('vesper-swim-03-skirt');
  const vite = await createServer({ server: { middlewareMode: true, hmr: false, ws: false }, optimizeDeps: { noDiscovery: true }, logLevel: 'error' });
  try {
    const { fitSwimWrap } = await vite.ssrLoadModule('/src/game/characters/fittedWardrobe/swimSkirt.ts');
    const { wardrobeCoverageSurface } = await vite.ssrLoadModule('/src/game/characters/wardrobeCoverage.ts');
    for (const { id } of catalog.filter(row => row.slot === 'briefs')) {
      const skirt = sourceWrap.clone(), briefs = await load(id);
      const cloth = skirt.getObjectByProperty('isSkinnedMesh', true);
      const briefPanels = [];
      briefs.traverse(mesh => { if (mesh.isSkinnedMesh) briefPanels.push([mesh, mesh.geometry]); });
      const source = cloth.geometry;
      const briefSurfaces = briefPanels.map(([, geometry]) => wardrobeCoverageSurface(geometry));
      assert(briefSurfaces.length && briefSurfaces.every(Boolean), id + ' has fitted panels');
      const intersectsBriefs = geometry => {
        const surface = wardrobeCoverageSurface(geometry);
        try {
          return briefSurfaces.some(brief => surface.bvhcast(brief, new Matrix4(), { intersectsTriangles: (a, b) => a.intersectsTriangle(b) }));
        } finally {
          surface.geometry.dispose();
        }
      };
      const geometries = [];
      try {
        if (id === 'vesper-swim-15-bottom') assert(intersectsBriefs(source), 'unadjusted waist reproduces the hip crossing');
        geometries.push(...fitSwimWrap(skirt, briefs));
        assert.equal(geometries[0], cloth.geometry);
        assert(!intersectsBriefs(cloth.geometry), id + ' crosses a skirt triangle');
        for (const [panel, original] of briefPanels) assert.equal(panel.geometry, original);
        assert.deepEqual(cloth.geometry.index.array, source.index.array);
        for (const attribute of ['uv', 'skinIndex', 'skinWeight']) {
          assert.deepEqual(cloth.geometry.getAttribute(attribute).array, source.getAttribute(attribute).array);
        }
        const before = source.getAttribute('position'), after = cloth.geometry.getAttribute('position');
        for (let i = 0; i < before.count; i++) {
          assert.equal(after.getY(i), before.getY(i), 'preserve the height of the waistband, slit and hems');
          if (before.getY(i) < .70) {
            assert.equal(after.getX(i), before.getX(i));
            assert.equal(after.getZ(i), before.getZ(i));
          }
        }
        const [repeat] = fitSwimWrap(sourceWrap.clone(), briefs);
        geometries.push(repeat);
        assert.notEqual(repeat, cloth.geometry);
        assert.notEqual(repeat.getAttribute('position'), after);
        assert.deepEqual(repeat.getAttribute('position').array, after.array);
      } finally {
        for (const geometry of geometries) geometry.dispose();
        for (const brief of briefSurfaces) brief.geometry.dispose();
      }
    }
  } finally {
    await vite.close();
  }
});

test('matched HD garments share their maps while separate dyes and source textures retain their owners', async () => {
  const { MeshStandardMaterial, Texture } = await import('three');
  const vite = await createServer({ server: { middlewareMode: true, hmr: false, ws: false }, optimizeDeps: { noDiscovery: true }, logLevel: 'error' });
  try {
    const { shareSwimwearAtlas } = await vite.ssrLoadModule('/src/game/characters/fittedWardrobe/swimwearAtlas.ts');
    const keyed = catalog.filter(item => item.pbrAtlasSha256);
    const styles = new Set(keyed.map(item => item.id.split('-')[2]));
    assert.equal(keyed.length, 32);
    assert.deepEqual([...styles].sort(), Array.from({ length: 15 }, (_, i) => String(i + 1).padStart(2, '0')));
    assert.equal(new Set(keyed.map(item => item.pbrAtlasSha256)).size, styles.size);
    for (const style of styles) {
      const pieces = catalog.filter(item => item.id.startsWith(`vesper-swim-${style}-`));
      assert(pieces.length >= 2);
      assert.match(pieces[0].pbrAtlasSha256, /^[0-9a-f]{64}$/);
      assert(pieces.every(item => item.pbrAtlasSha256 === pieces[0].pbrAtlasSha256));
    }
    let disposals = 0;
    function source() {
      const [map, normalMap, orm] = Array.from({ length: 3 }, () => {
        const texture = new Texture();
        texture.addEventListener('dispose', () => { disposals++; });
        return texture;
      });
      return new MeshStandardMaterial({ map, normalMap, aoMap: orm, roughnessMap: orm, metalnessMap: orm });
    }
    const digest = id => keyed.find(item => item.id === id)?.pbrAtlasSha256;
    const atlases = new Map(), originalTop = source(), originalBottom = source();
    const top = originalTop.clone(), matched = originalBottom.clone(), mixed = source(), legacy = source();
    const mixedMap = mixed.map, legacyMap = legacy.map;
    shareSwimwearAtlas(atlases, digest('vesper-swim-11-top'), top);
    shareSwimwearAtlas(atlases, digest('vesper-swim-11-bottom'), matched);
    shareSwimwearAtlas(atlases, digest('vesper-swim-15-bottom'), mixed);
    shareSwimwearAtlas(atlases, undefined, legacy);
    for (const key of ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap']) {
      assert.equal(top[key], matched[key]); assert.notEqual(top[key], mixed[key]);
      assert.notEqual(matched[key], originalBottom[key]);
    }
    assert.equal(new Set([top.map, top.normalMap, top.aoMap, matched.map, matched.normalMap, matched.aoMap]).size, 3);
    assert.equal(mixed.map, mixedMap); assert.equal(legacy.map, legacyMap);
    const opaque = source(), sheer = source(), hardware = source();
    sheer.transparent = true; sheer.depthWrite = false; sheer.opacity = .62;
    hardware.metalness = .83;
    for (const material of [opaque, sheer, hardware]) {
      shareSwimwearAtlas(atlases, digest('vesper-swim-07-top'), material);
    }
    assert.equal(sheer.map, opaque.map); assert.equal(hardware.normalMap, opaque.normalMap);
    assert.equal(sheer.transparent, true); assert.equal(sheer.depthWrite, false);
    assert.equal(sheer.opacity, .62); assert.equal(opaque.transparent, false);
    assert.equal(hardware.metalness, .83); assert.notEqual(opaque.map, mixed.map);

    const secondOutfit = originalBottom.clone();
    shareSwimwearAtlas(new Map(), digest('vesper-swim-11-bottom'), secondOutfit);
    assert.equal(secondOutfit.map, originalBottom.map);
    top.color.set('#78396e'); matched.color.set('#23202c');
    assert.notEqual(top.color.getHex(), matched.color.getHex());
    for (const material of [top, matched, mixed, legacy, secondOutfit, opaque, sheer, hardware]) material.dispose();
    assert.equal(disposals, 0);
  } finally {
    await vite.close();
  }
});

test('Vesper 08 and 09 use artist lace on the fitted UVs, while 10 keeps the solid side ties', {
  skip: !process.env.VESPER_SWIM_MODELS && 'Supply the private swimwear directory',
}, async () => {
  const { join } = await import('node:path');
  const { createHash } = await import('node:crypto');
  const { default: sharp } = await import('sharp');
  const digest = bytes => createHash('sha256').update(bytes).digest('hex');
  const rows = catalog.filter(row => /^vesper-swim-(08|09|10)-/.test(row.id));
  assert.equal(rows.length, 6);
  for (const item of rows) {
    const bytes = await readFile(join(process.env.VESPER_SWIM_MODELS, item.id + '.glb'));
    assert.equal(bytes.length, item.size, item.id);
    assert.equal(digest(bytes), item.sha256, item.id);
    assert.equal(item.preserveSkin, true);
    const length = bytes.readUInt32LE(12);
    const doc = JSON.parse(bytes.subarray(20, 20 + length));
    const view = index => {
      const { byteOffset = 0, byteLength } = doc.bufferViews[index];
      const start = 28 + length + byteOffset;
      return bytes.subarray(start, start + byteLength);
    };
    const images = doc.images.map(image => view(image.bufferView));
    assert.equal(digest(Buffer.concat(images)), item.pbrAtlasSha256, item.id);
    const laceStyle = !item.id.startsWith('vesper-swim-10-');
    const groups = doc.meshes.flatMap(mesh => mesh.primitives);
    let lace = 0, hardware = 0, fabric = 0;
    for (const group of groups) {
      const material = doc.materials[group.material];
      const base = material.pbrMetallicRoughness.baseColorTexture;
      assert.equal(base.texCoord ?? 0, 0);
      assert.ok(group.attributes.TEXCOORD_0 !== undefined);
      assert.ok(material.normalTexture && material.occlusionTexture && material.pbrMetallicRoughness.metallicRoughnessTexture);
      if (material.extras.tintChannel === 'hardware') {
        assert.equal(material.alphaMode, 'OPAQUE');
        hardware++;
      } else if (material.alphaMode === 'BLEND') {
        lace++;
        assert.equal(material.extras.tintChannel, 'fabric');
        const image = doc.textures[base.index].extensions.EXT_texture_webp.source;
        const { data, info } = await sharp(images[image]).raw().toBuffer({ resolveWithObject: true });
        assert.equal(info.channels, 4);
        // Sample the actual triangles. An unused transparent corner of the atlas cannot pass this test.
        const uv = doc.accessors[group.attributes.TEXCOORD_0], indices = doc.accessors[group.indices];
        assert.equal(uv.componentType, 5126);
        assert.equal(indices.componentType, 5123);
        const coords = view(uv.bufferView), index = view(indices.bufferView);
        let open = 0, thread = 0;
        for (let j = 0; j < indices.count; j += 3) {
          let u = 0, v = 0;
          for (let k = 0; k < 3; k++) {
            const vertex = index.readUInt16LE((indices.byteOffset ?? 0) + (j + k) * 2);
            const at = (uv.byteOffset ?? 0) + vertex * (doc.bufferViews[uv.bufferView].byteStride ?? 8);
            u += coords.readFloatLE(at);
            v += coords.readFloatLE(at + 4);
          }
          const x = Math.floor(u / 3 * info.width), y = Math.floor(v / 3 * info.height);
          assert(x >= 0 && x < info.width && y >= 0 && y < info.height);
          const alpha = data[(y * info.width + x) * 4 + 3];
          if (alpha < 190) open++;
          if (alpha > 210) thread++;
        }
        assert(open > indices.count / 30 && thread > 0, item.id + ' lost lace contrast');
      } else {
        assert.equal(material.alphaMode, 'OPAQUE');
        fabric++;
      }
    }
    assert(fabric > 0);
    assert.equal(lace > 0, laceStyle);
    assert.equal(hardware > 0, laceStyle && item.slot === 'bra');
  }
});
