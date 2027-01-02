import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ClampToEdgeWrapping, LinearMipmapLinearFilter, MeshStandardMaterial, RepeatWrapping,
} from 'three';
import {TREADS, initialWheels} from '../src/game/heroes/wheelStudio.ts';
import {fittedWheel} from '../src/vehicles/cosmetics/fittedWheel.ts';
import {TIRE_COLOR, acquireTireMaps, applyTireSurface} from '../src/vehicles/cosmetics/tireSurface.ts';

const patterns = Object.keys(TREADS).filter(key => key !== 'donor');
const layers = ({road, sidewall}) => [...Object.values(road), ...Object.values(sidewall)];

test('all tread designs generate distinct, small, tileable PBR maps without a canvas', () => {
  const roads = [];
  for (const tread of patterns) {
    const maps = acquireTireMaps(tread);
    const {road, sidewall} = maps;
    const count = road.map.repeat.y;
    assert.ok(count > 1 && Number.isInteger(count));
    assert.equal(sidewall.map.repeat.x, count);
    let bytes = 0;
    for (const face of [road, sidewall]) {
      const {width, height} = face.map.image;
      for (const texture of Object.values(face)) {
        assert.equal(texture.isDataTexture, true);
        assert.equal(texture.image.width, width);
        assert.equal(texture.image.height, height);
        assert.equal(texture.wrapS, face === road ? ClampToEdgeWrapping : RepeatWrapping);
        assert.equal(texture.wrapT, face === road ? RepeatWrapping : ClampToEdgeWrapping);
        assert.deepEqual(texture.repeat.toArray(), face === road ? [1, count] : [count, 1]);
        assert.equal(texture.minFilter, LinearMipmapLinearFilter);
        assert.ok(texture.generateMipmaps && texture.anisotropy > 1);
        bytes += texture.image.data.byteLength;
      }
      const normals = face.normalMap.image.data;
      const roughness = face.roughnessMap.image.data;
      let minMatte = 255, maxMatte = 0, minZ = 255;
      for (let i = 0; i < normals.length; i += 4) {
        const length = Math.hypot(normals[i]-128, normals[i+1]-128, normals[i+2]-128);
        assert.ok(Math.abs(length - 127) < 2);
        minZ = Math.min(minZ, normals[i+2]);
        minMatte = Math.min(minMatte, roughness[i+1]);
        maxMatte = Math.max(maxMatte, roughness[i+1]);
      }
      assert.ok(minMatte > 140 && maxMatte - minMatte >= 20);
      assert.ok(minZ > 127, 'outward tangent-space normals');
      if (face === road && tread !== 'slick') assert.ok(minZ < 210, tread);
    }
    assert.ok(bytes <= 144 * 1024, 'one set per tread, before mipmaps');
    const pixels = Buffer.from(road.map.image.data);
    assert.ok(roads.every(other => !pixels.equals(other)), tread);
    roads.push(pixels);
    // Both road edges continue into the sidewall at the same pitch, including
    // the start/end of the tile. A slick has rubber here, never a drainage cut.
    const {width, height} = sidewall.map.image;
    assert.equal(width, road.map.image.height);
    for (let x = 0; x < width; x++) {
      const wall = sidewall.map.image.data[((height - 1) * width + x) * 4];
      for (const edge of [0, road.map.image.width - 1]) {
        const contact = pixels[(x * road.map.image.width + edge) * 4];
        if (tread === 'slick') assert.ok(contact > 160 && wall > 160);
        else if (contact < 80) assert.ok(wall < 140, tread);
      }
    }
    maps.release();
  }
});

test('different rims, finishes and sizes use the same resolved tire maps', () => {
  for (const [vehicle, pattern] of [['brz', 'street'], ['ae86', 'sport'], ['cx30', 'tour']]) {
    const reference = acquireTireMaps(pattern);
    const setup = initialWheels(vehicle);
    const releases = [];
    for (const wheel of [setup.front, setup.rear, {...setup.front, rim:'steel', finish:'chrome', tireWidth:115}, {...setup.rear, tread:pattern}]) {
      const road = new MeshStandardMaterial();
      const wall = new MeshStandardMaterial();
      releases.push(applyTireSurface(wheel, road, wall));
      for (const [material, source] of [[road, reference.road], [wall, reference.sidewall]]) {
        assert.equal(material.metalness, 0);
        assert.equal(material.roughness, 1);
        assert.equal(material.color.getHex(), TIRE_COLOR);
        for (const key of Object.keys(source)) assert.equal(material[key], source[key]);
        material.dispose();
      }
    }
    reference.release();
    releases.forEach(release => release());
  }
});

test('a warm cache survives toggles, then disposes only unused texture sets', () => {
  const first = acquireTireMaps('mud');
  const discarded = [];
  for (const texture of layers(first)) texture.addEventListener('dispose', () => discarded.push(texture));
  first.release();
  const second = acquireTireMaps('mud');
  const third = acquireTireMaps('mud');
  assert.equal(first.road, second.road);
  assert.equal(second.sidewall, third.sidewall);
  second.release();
  second.release();
  const churn = () => patterns.filter(id => id !== 'mud').forEach(id => acquireTireMaps(id).release());
  churn();
  assert.equal(discarded.length, 0, 'another viewer is using this set');
  third.release();
  churn();
  assert.equal(discarded.length, 6);
  assert.ok(layers(first).every(texture => discarded.includes(texture)));
  const next = acquireTireMaps('mud');
  assert.notEqual(next.road.map, first.road.map);
  assert.deepEqual(next.road.map.image.data, first.road.map.image.data, 'deterministic after eviction');
  next.release();
});

test('the tread meets both fitted shoulders without changing radius or painting the stripe', () => {
  const wheel = {...initialWheels('brz').front, wall:'red'};
  const radius = 1.55;
  const {mesh, dispose} = fittedWheel(wheel, radius, 1.1, 0);
  const maps = acquireTireMaps('street');
  const {index, groups, attributes:{position, uv}} = mesh.geometry;
  const road = mesh.material.findIndex(material => material.map === maps.road.map);
  const sidewall = mesh.material.findIndex(material => material.map === maps.sidewall.map);
  assert.ok(mesh.material.some(material => material.color.getHex() === 0xe53326 && !material.map));
  const points = group => {
    const {start, count} = groups.find(item => item.materialIndex === group);
    return [...new Set(index.array.slice(start, start + count))];
  };
  // The wall has a separate vertex at each road edge. Match by position
  // and angular coordinate, preserving both endpoints of the UV seam.
  const key = (i, angle) => [position.getX(i), position.getY(i), position.getZ(i), angle].join(',');
  const shoulders = new Set(points(sidewall).filter(i => uv.getY(i) === 1).map(i => key(i, uv.getX(i))));
  for (const i of points(road)) {
    assert.ok(Math.abs(Math.hypot(position.getX(i), position.getY(i)) - radius) < 1e-6);
    assert.ok(shoulders.delete(key(i, uv.getY(i))));
  }
  assert.equal(shoulders.size, 0);
  dispose();
  maps.release();
});
