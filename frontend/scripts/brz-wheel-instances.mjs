import { InstancedMesh, Matrix4 } from 'three';

// Static inspection viewer only. The car can move as a whole. The driving rig
// needs per-frame steering and suspension updates and keeps its separate parts.
export function instanceBrzWheels(root) {
  root.updateWorldMatrix(true, true);
  const inverse = root.matrixWorld.clone().invert();
  const corners = ['FL', 'FR', 'RL', 'RR'].map(id =>
    root.getObjectByName('WHEEL_' + id + '_Detail'));
  if (corners.some(group => group?.children.length !== 4)) throw Error('Missing BRZ wheel details');
  // Validate every slot before touching the scene. Never substitute one
  // corner's material or geometry for another during batching.
  const slots = corners[0].children.map((reference, i) => corners.map(group => {
    const mesh = group.children[i];
    if (!mesh.isMesh || mesh.geometry !== reference.geometry || mesh.material !== reference.material ||
        Array.isArray(mesh.material)) throw Error('Incompatible BRZ wheel detail');
    const pose = new Matrix4().multiplyMatrices(inverse, mesh.matrixWorld);
    if (!(pose.determinant() > 0)) throw Error('Invalid BRZ wheel transform');
    return { mesh, pose };
  }));
  const batches = slots.map(parts => {
    const { geometry, material } = parts[0].mesh;
    const batch = new InstancedMesh(geometry, material, parts.length);
    batch.name = 'Instanced_' + material.name;
    parts.forEach(({ mesh, pose }, i) => {
      batch.setMatrixAt(i, pose);
      mesh.removeFromParent();
    });
    batch.instanceMatrix.needsUpdate = true;
    batch.computeBoundingSphere();
    root.add(batch);
    return batch;
  });
  return {
    counts: { corners: corners.length, before: slots.flat().length, after: batches.length },
    dispose() {
      for (const batch of batches) {
        batch.removeFromParent();
        batch.dispose();
      }
      // Restore the shared source meshes for normal material/geometry teardown.
      for (const parts of slots) parts.forEach(({ mesh }, i) => corners[i].add(mesh));
    },
  };
}

// The separate badge texture is already absent in the pack. The FR chrome
// primitive also contains raised emblem geometry above the plain center cap.
// On this measured wheel the emblem ends at 27.6 mm, lugs begin at 45.3 mm.
// Filter only the viewer-owned index before the first upload. All four corners
// share this geometry, and the retained vertices/attributes remain unchanged.
export function removeBrzHubEmblem(root) {
  const parts = root.getObjectByName('WHEEL_FR_Detail').children;
  const chrome = parts.find(m => m.material.name.endsWith('_rim_chrome')).geometry;
  const { index, attributes: { position } } = chrome;
  if (position.count !== 17687 || index?.count !== 17721) throw Error('Unexpected BRZ rim geometry');
  const inside = i => Math.hypot(position.getY(i) - .00631, position.getZ(i) + .02097) < .035;
  const retained = [];
  for (let j = 0; j < index.count; j += 3) {
    const a = index.getX(j), b = index.getX(j + 1), c = index.getX(j + 2);
    if (inside(a) && inside(b) && inside(c)) continue;
    retained.push(a, b, c);
  }
  if (retained.length !== 4467 * 3) throw Error('Unexpected BRZ hub emblem');
  chrome.setIndex(retained);
}
