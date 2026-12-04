import test from 'node:test';
import assert from 'node:assert/strict';
import { BufferGeometry, Float32BufferAttribute, Group, Mesh, PerspectiveCamera, Quaternion, Vector3 } from 'three';
import { bindWindshieldSurface, clearDriverWiperSweep, createWindshieldGeometry,
  getDriverWiperSweep, getWindshieldSurface, setDriverWiperSweep, windshieldWiperPass } from '../src/effects/windshieldSurface.ts';

function windshield() {
  const model = new Group();
  model.position.set(15, .4, -12);
  model.rotation.y = .65;
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute([
    -.74, .8, -.94, 0, .79, -1, .74, .8, -.94,
    -.57, 1.17, -.14, 0, 1.18, -.13, .57, 1.17, -.14,
  ], 3));
  geometry.setAttribute('uv', new Float32BufferAttribute(Array(12).fill(.42), 2));
  geometry.setIndex([0, 1, 3, 3, 1, 4, 1, 2, 4, 4, 2, 5]);
  const source = new Mesh(geometry);
  source.name = 'WINDSHIELD';
  source.rotation.y = Math.PI;
  source.position.z = -.04;
  model.add(source);
  model.updateWorldMatrix(true, true);
  return { model, source };
}

test('rain uses every curved windshield triangle and continuous edge-to-edge UVs', () => {
  const { model, source } = windshield();
  const authoredUV = [...source.geometry.attributes.uv.array];
  const rain = createWindshieldGeometry(source, model);
  assert.ok(rain);
  assert.notEqual(rain, source.geometry);
  assert.notEqual(rain.attributes.position, source.geometry.attributes.position, 'owned geometry can be safely disposed');
  assert.deepEqual([...rain.attributes.position.array], [...source.geometry.attributes.position.array]);
  assert.deepEqual([...rain.index.array], [...source.geometry.index.array]);
  assert.deepEqual([...source.geometry.attributes.uv.array], authoredUV, 'the model atlas stays untouched');
  for (const axis of [0, 1]) {
    const values = [...rain.attributes.uv.array].filter((_, index) => index % 2 === axis);
    assert.ok(values.every(value => value >= 0 && value <= 1));
    assert.equal(Math.min(...values), 0);
    assert.equal(Math.max(...values), 1);
  }
  assert.ok(rain.boundingSphere.radius > 0);
  rain.dispose();
});

test('physical rain coverage follows the complete glass at portrait, wide and ultrawide aspect ratios', () => {
  const { model, source } = windshield();
  const rain = createWindshieldGeometry(source, model);
  const camera = new PerspectiveCamera(64, 1, .01, 200);
  const sourcePoint = new Vector3(), rainPoint = new Vector3();
  for (const aspect of [9 / 16, 1, 16 / 9, 21 / 9]) {
    camera.aspect = aspect;
    camera.updateProjectionMatrix();
    for (const eye of [[.36, 1.03, -.02], [.36, .94, -.19], [.24, 1.06, -.1]]) {
      camera.position.fromArray(eye).applyMatrix4(model.matrixWorld);
      camera.lookAt(new Vector3(eye[0], eye[1] - .06, 20).applyMatrix4(model.matrixWorld));
      camera.updateWorldMatrix(true, false);
      for (let i = 0; i < source.geometry.attributes.position.count; i++) {
        sourcePoint.fromBufferAttribute(source.geometry.attributes.position, i).applyMatrix4(source.matrixWorld).project(camera);
        rainPoint.fromBufferAttribute(rain.attributes.position, i).applyMatrix4(source.matrixWorld).project(camera);
        assert.ok(sourcePoint.distanceTo(rainPoint) < 1e-9, `all glass edges remain covered at aspect ${aspect}`);
      }
    }
  }
  rain.dispose();
});

test('bindings track the actual moving model and stale cleanup cannot remove a replacement', () => {
  const first = windshield(), replacement = windshield();
  let sourceDisposals = 0;
  first.source.geometry.addEventListener('dispose', () => sourceDisposals++);
  const releaseFirst = bindWindshieldSurface('driver', first.model, true);
  const firstBinding = getWindshieldSurface('driver');
  assert.equal(firstBinding.source, first.source);
  assert.equal(firstBinding.hasPhysicalWipers, true);
  let ownedDisposals = 0;
  firstBinding.geometry.addEventListener('dispose', () => ownedDisposals++);
  const before = firstBinding.source.getWorldPosition(new Vector3());
  first.model.position.x += 10;
  assert.ok(firstBinding.source.getWorldPosition(new Vector3()).distanceTo(before) > 9.9);
  const releaseReplacement = bindWindshieldSurface('driver', replacement.model);
  releaseFirst();
  releaseFirst();
  assert.equal(ownedDisposals, 1);
  assert.equal(sourceDisposals, 0);
  assert.equal(getWindshieldSurface('driver').source, replacement.source);
  releaseReplacement();
  assert.equal(getWindshieldSurface('driver'), undefined);
});

test('missing or rear-only glass uses fallback and physical rigs share the one visual sweep', () => {
  const { model, source } = windshield();
  source.name = 'REAR_WINDSHIELD';
  const release = bindWindshieldSurface('unsupported', model, true);
  assert.equal(getWindshieldSurface('unsupported'), undefined);
  assert.equal(getDriverWiperSweep('unsupported'), 0);
  setDriverWiperSweep('unsupported', .73);
  assert.equal(getDriverWiperSweep('unsupported'), .73);
  clearDriverWiperSweep('unsupported');
  assert.equal(getDriverWiperSweep('unsupported'), 0);
  release();
});

test('clearing follows both physical rubber segments with their independent spindle axes and sweep angles', () => {
  const { model, source } = windshield();
  // Measured source-model rubber contact ends; the arm and linkage deliberately
  // extend nearer each pivot and must not clear glass themselves.
  const measurements = [
    { name: 'left', origin: [.636712, .748, .889869], near: [.364443, .816511, .815244], far: [-.161173, .812880, .859327],
      axis: [.226419, .778151, .585845], radians: -80 * Math.PI / 180 },
    { name: 'right', origin: [.269712, .768, .909869], near: [-.226537, .805533, .863212], far: [-.674374, .813133, .686205],
      axis: [.069299, .793276, .604906], radians: -.86 },
  ];
  for (const measure of measurements) {
    const pivot = new Group();
    pivot.name = `brz-wiper-${measure.name}-pivot`;
    pivot.position.fromArray(measure.origin);
    pivot.userData.windshieldWiper = {
      axis: new Vector3(...measure.axis).normalize().toArray(), radians: measure.radians,
      near: new Vector3(...measure.near).sub(pivot.position).toArray(),
      far: new Vector3(...measure.far).sub(pivot.position).toArray(),
    };
    model.add(pivot);
  }
  const release = bindWindshieldSurface('physical-driver', model, true);
  const { wipers, geometry } = getWindshieldSurface('physical-driver');
  assert.equal(wipers.length, 2);
  const rotation = new Quaternion();
  for (const [index, measure] of measurements.entries()) {
    const axis = new Vector3(...measure.axis).normalize();
    const origin = new Vector3(...measure.origin), near = new Vector3(...measure.near).sub(origin), far = new Vector3(...measure.far).sub(origin);
    for (const pass of [0, .25, .5, .75, 1]) {
      rotation.setFromAxisAngle(axis, measure.radians * pass);
      for (const span of [.05, .5, .95]) {
        const contact = near.clone().lerp(far, span).applyQuaternion(rotation).add(origin);
        assert.ok(Math.abs(windshieldWiperPass(wipers[index], contact) - pass) < 1e-8,
          `${measure.name} rubber contact at ${pass} indexes that exact cycle history`);
      }
    }
    for (const pass of [-.1, 1.1]) {
      const outsideArc = near.clone().lerp(far, .5).applyAxisAngle(axis, measure.radians * pass).add(origin);
      assert.equal(windshieldWiperPass(wipers[index], outsideArc), null, 'glass beyond either reversal remains wet');
    }
    assert.equal(windshieldWiperPass(wipers[index], near.clone().multiplyScalar(.5).add(origin)), null, 'the metal arm does not clear glass');
    assert.equal(windshieldWiperPass(wipers[index], far.clone().multiplyScalar(1.2).add(origin)), null, 'glass beyond the rubber tip remains wet');
    const projected = geometry.attributes[index ? 'wipeRight' : 'wipeLeft'];
    for (let vertex = 0; vertex < source.geometry.attributes.position.count; vertex++) {
      const point = model.worldToLocal(source.localToWorld(new Vector3().fromBufferAttribute(source.geometry.attributes.position, vertex)));
      point.sub(wipers[index].origin);
      assert.ok(Math.abs(projected.getX(vertex) - point.dot(wipers[index].horizontal)) < 1e-6);
      assert.ok(Math.abs(projected.getY(vertex) - point.dot(wipers[index].vertical)) < 1e-6);
    }
  }
  assert.equal(source.geometry.getAttribute('wipeLeft'), undefined, 'the cached source stays untouched');
  release();
});
