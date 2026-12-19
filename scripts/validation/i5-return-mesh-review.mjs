import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';

const roadTool = '4e8eaa7b2953e1eb16116f879fd4441328126f09';
const world = '8936913b77ce71f693213561c2d261402719a2d1';
const digest = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');

export function inspectFaces(triangles) {
  const edges = new Map();
  let upward = 0, downward = 0;
  for (const face of triangles) {
    assert.ok(face.length === 3 && face.every(p => p.length === 3 && p.every(Number.isFinite)));
    const [a, b, c] = face;
    const normalY = (b[2]-a[2])*(c[0]-a[0]) - (b[0]-a[0])*(c[2]-a[2]);
    assert.notEqual(normalY, 0, 'zero projected area');
    if (normalY > 0) upward++;
    else downward++;
    const keys = face.map(p => JSON.stringify(p));
    for (let i = 0; i < 3; i++) {
      const start = keys[i], end = keys[(i+1)%3];
      const key = JSON.stringify([start,end].sort());
      const uses = edges.get(key) ?? [];
      uses.push(start);
      edges.set(key, uses);
    }
  }
  let boundary = 0, interior = 0;
  for (const uses of edges.values()) {
    if (uses.length === 1) boundary++;
    else {
      assert.equal(uses.length, 2, 'non-manifold edge');
      assert.notEqual(uses[0], uses[1], 'inconsistent winding at shared edge');
      interior++;
    }
  }
  return {upward, downward, interior, boundary};
}

if (import.meta.main) {
  const cwd = process.argv[2];
  assert.ok(cwd, 'pass the path to a clean pinned road-tool checkout');
  const run = (bin, args) => execFileSync(bin, args, {cwd, encoding:'utf8'});
  assert.equal(run('git', ['rev-parse','HEAD']).trim(), roadTool);
  assert.equal(run('git', ['status','--porcelain','--','frontend/scripts']).trim(), '');
  const report = kind => JSON.parse(run(process.execPath,
    ['frontend/scripts/i5-sr905-return-' + kind + '.mjs', world]));
  const surface = report('surface'), handoff = report('handoff');
  assert.equal(surface.revision, world);
  assert.equal(handoff.worldId, 'binational_practice');
  assert.deepEqual(handoff.connection.sourceAdjacency, [4291,3608]);
  const geometry = digest(surface.triangles);
  assert.equal(geometry, handoff.collider.geometrySha256);
  const {revisionSha256, id, shape, solid, bounds} = handoff.collider;
  assert.equal(digest({version:1, id, solid, surface:handoff.collider.surface, shape,
    geometrySha256:geometry, triangles:surface.triangles, bounds,
    sourceCollisionSha256:surface.collisionSha256}), revisionSha256);
  const {movementRevisionSha256, ...movement} = handoff.connection;
  assert.equal(movement.colliderRevisionSha256, revisionSha256);
  assert.equal(movement.navigationSha256, surface.navigationSha256);
  assert.equal(digest({version:1,...movement}), movementRevisionSha256);
  const paired = digest({movementRevisionSha256, colliderRevisionSha256:revisionSha256,
    navigationSha256:surface.navigationSha256, sourceCollisionSha256:surface.collisionSha256});
  assert.equal(paired, handoff.pairedReleaseSha256);
  assert.equal(paired, 'df339ff7058cc3a71b32a09ea08d1bc87b7c573e36820a9d63a89acad1a08500');
  const faces = inspectFaces(surface.triangles);
  assert.equal(faces.interior, 81);
  assert.equal(faces.boundary, 84);
  const file = 'avenlab-server/src/assets/blocks/binational_practice_colliders.json';
  const bytes = execFileSync('git', ['show', world + ':' + file], {cwd, maxBuffer:64*1024*1024});
  assert.equal(createHash('sha256').update(bytes).digest('hex'), surface.collisionSha256);
  const objects = JSON.parse(bytes).authored_layout.objects;
  const supportFaces = handoff.residency.dependencyReaders.map(({placementId, sourceIndex}) => {
    const object = objects[sourceIndex];
    assert.equal(object.id, placementId);
    assert.ok(object.size.every(length => length > 0));
    // Positive axis scaling, translation and yaw preserve the sign of normal Y.
    const {points, columns} = object.terrain;
    const grid = [];
    for (let a = 0; a + columns < points.length; a++) {
      if ((a+1) % columns === 0) continue;
      const b = a + columns;
      grid.push([points[a],points[b],points[a+1]], [points[a+1],points[b],points[b+1]]);
    }
    return {placementId, ...inspectFaces(grid)};
  });
  console.log(JSON.stringify({roadTool, world, paired, faces, supportFaces}));
  if (process.argv.includes('--require-upward')) {
    assert.ok(supportFaces.every(row => row.upward > 0 && row.downward === 0));
    assert.equal(faces.downward, 0, 'candidate faces oppose the Y-up source pavement');
  }
}
