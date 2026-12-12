#!/usr/bin/env node
/** Replay private mall review routes through the installed Rapier JS controller.
 *
 * Usage: node scripts/assets/validate_shopping_mall_rapier.mjs
 *          <private-collision.json-or-bin> <private-review.json> <private-report.json>
 *
 * No authored mesh data or generated reports belong in the source repository.
 * This is a local JavaScript physics check, not an authoritative Rust, browser,
 * multiplayer, or physical-device acceptance result.
 */
import { createHash } from 'node:crypto';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import RAPIER from '../../frontend/node_modules/@dimforge/rapier3d-compat/rapier.cjs.js';

const [collisionArgument, reviewArgument, reportArgument] = process.argv.slice(2);
if (!collisionArgument || !reviewArgument || !reportArgument) {
  console.error('Usage: validate_shopping_mall_rapier.mjs <private-collision> <private-review> <private-report>');
  process.exit(2);
}
const repository = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const collisionPath = path.resolve(collisionArgument);
const reviewPath = path.resolve(reviewArgument);
const reportPath = path.resolve(reportArgument);
if (!path.relative(repository, reportPath).startsWith(`..${path.sep}`)) {
  throw new Error('Keep the generated report outside the public repository.');
}

const collisionBytes = await readFile(collisionPath);
const reviewBytes = await readFile(reviewPath);
const catalog = JSON.parse(collisionBytes);
const review = JSON.parse(reviewBytes);
const asset = catalog.assets.find((candidate) => candidate.id === 'shopping-mall-galleria');
if (catalog.format !== 'avensky-shopping-mall-collision' || !asset || !review.routes?.length) {
  throw new Error('Expected the private mall collision catalog and review itinerary.');
}
const digest = (bytes) => createHash('sha256').update(bytes).digest('hex');
const vector = (a) => ({ x: a[0], y: a[1], z: a[2] });
const array = (v) => [v.x, v.y, v.z];
const round = (x) => Math.round(x * 1e6) / 1e6;
const rounded = (a) => a.map(round);
const horizontalDistance = (a, b) => Math.hypot(a[0] - b[0], a[2] - b[2]);
const FULL_HEIGHT = 2 * (0.52 + 0.29);
const settings = {
  timestepSeconds: 1 / 60,
  capsuleRadiusMetres: 0.29,
  capsuleHalfSegmentMetres: 0.52,
  capsuleFullHeightMetres: FULL_HEIGHT,
  walkingSpeedMetresPerSecond: 2.45,
  gravityMetresPerSecondSquared: 14.5,
  terminalSpeedMetresPerSecond: 24,
  contactOffsetMetres: FULL_HEIGHT * 0.01,
  snapToGroundMetres: FULL_HEIGHT * 0.2,
  autostep: false,
  maximumSlopeDegrees: 45,
  minimumSlideSlopeDegrees: 45,
  jumpInput: false,
  statePrecision: 'f32 feet and vertical speed, matching the server Real type',
  waypointHorizontalToleranceMetres: 0.035,
  waypointVerticalToleranceMetres: 0.18,
};
const CENTER = FULL_HEIGHT / 2;
const DT = settings.timestepSeconds;
const walkStep = settings.walkingSpeedMetresPerSecond * DT;
const routeById = new Map(review.routes.map((route) => [route.id, route]));
const requiredRoute = (id) => {
  const route = routeById.get(id);
  if (!route?.waypoints?.length) throw new Error(`Review lacks route ${id}`);
  return route.waypoints;
};
const southEntry = requiredRoute('south-entry');
const southAscent = requiredRoute('south-ascent');
const upperGallery = requiredRoute('upper-gallery');
const southRoundTrip = [
  ...southEntry,
  ...southAscent.slice(1),
  ...upperGallery.slice(1),
  ...southAscent.slice(0, -1).reverse().map((p) => ({ ...p, id: `return-${p.id}` })),
  ...southEntry.slice(0, -1).reverse().map((p) => ({ ...p, id: `return-${p.id}` })),
];

function placementTransform(placement) {
  const radians = placement.yaw * Math.PI / 180;
  const c = Math.cos(radians), s = Math.sin(radians);
  return {
    point(p) {
      const [x, y, z] = p.map((v, i) => v * placement.scale[i]);
      return [placement.position[0] + c * x + s * z,
        placement.position[1] + y,
        placement.position[2] - s * x + c * z];
    },
    inverse(p) {
      const x = p[0] - placement.position[0];
      const z = p[2] - placement.position[2];
      return [(c * x - s * z) / placement.scale[0],
        (p[1] - placement.position[1]) / placement.scale[1],
        (s * x + c * z) / placement.scale[2]];
    },
    rotation: { x: 0, y: Math.sin(radians / 2), z: 0, w: Math.cos(radians / 2) },
  };
}

await RAPIER.init();

function createScene(placement, meshes = asset.colliders) {
  const world = new RAPIER.World({ x: 0, y: -settings.gravityMetresPerSecondSquared, z: 0 });
  world.timestep = DT;
  const transform = placementTransform(placement);
  const roleByHandle = new Map();
  for (const mesh of meshes) {
    const vertices = Float32Array.from(mesh.vertices.flatMap((p) => p.map((v, i) => v * placement.scale[i])));
    const indices = Uint32Array.from(mesh.indices.flat());
    const collider = world.createCollider(RAPIER.ColliderDesc.trimesh(vertices, indices)
      .setTranslation(...placement.position).setRotation(transform.rotation));
    roleByHandle.set(collider.handle, mesh.role);
  }
  const character = world.createCollider(RAPIER.ColliderDesc.capsule(
    settings.capsuleHalfSegmentMetres, settings.capsuleRadiusMetres));
  const controller = world.createCharacterController(settings.contactOffsetMetres);
  controller.setSlideEnabled(true);
  controller.setMaxSlopeClimbAngle(Math.PI / 4);
  controller.setMinSlopeSlideAngle(Math.PI / 4);
  controller.disableAutostep();
  controller.enableSnapToGround(settings.snapToGroundMetres);
  controller.setApplyImpulsesToDynamicBodies(false);
  let feet = [0, 0, 0], verticalSpeed = 0, frames = 0;
  const filter = (collider) => collider.handle !== character.handle;

  function move(horizontalDelta = [0, 0, 0]) {
    verticalSpeed = Math.fround(Math.max(verticalSpeed - settings.gravityMetresPerSecondSquared * DT,
      -settings.terminalSpeedMetresPerSecond));
    const desired = { x: horizontalDelta[0], y: verticalSpeed * DT, z: horizontalDelta[2] };
    controller.computeColliderMovement(character, desired, RAPIER.QueryFilterFlags.EXCLUDE_SENSORS,
      undefined, filter);
    const translation = array(controller.computedMovement());
    feet = feet.map((v, i) => Math.fround(v + translation[i]));
    const grounded = controller.computedGrounded();
    if (grounded && verticalSpeed < 0) verticalSpeed = 0;
    character.setTranslation(vector([feet[0], feet[1] + CENTER, feet[2]]));
    world.updateSceneQueries();
    frames += 1;
    return { grounded, translation, desired, localFeet: transform.inverse(feet) };
  }

  function collisions() {
    const contacts = [];
    for (let i = 0; i < Math.min(controller.numComputedCollisions(), 8); i += 1) {
      const contact = controller.computedCollision(i);
      contacts.push({ role: roleByHandle.get(contact.collider?.handle) ?? 'unknown',
        point: rounded(transform.inverse(array(contact.witness1))), normal: rounded(array(contact.normal1)) });
    }
    return contacts;
  }

  function spawn(localFeet, settle = true) {
    feet = transform.point(localFeet);
    feet[1] += 0.05;
    feet = feet.map(Math.fround);
    verticalSpeed = 0;
    frames = 0;
    character.setTranslation(vector([feet[0], feet[1] + CENTER, feet[2]]));
    world.updateSceneQueries();
    if (settle) for (let i = 0; i < 60; i += 1) move();
  }

  function walkRoute(name, waypoints) {
    spawn(waypoints[0].position);
    const trace = [{ frame: frames, feet: rounded(transform.inverse(feet)) }];
    const legs = [];
    let totalDistance = 0, groundedFrames = 0, walkedFrames = 0;
    let minimumFeetY = Infinity, maximumFeetY = -Infinity;
    for (const waypoint of waypoints.slice(1)) {
      const target = transform.point(waypoint.position);
      const start = [...feet];
      const frameStart = frames;
      const maximumFrames = Math.ceil(horizontalDistance(start, target) / walkStep * 2.2) + 180;
      let stalled = 0, previousDistance = horizontalDistance(feet, target);
      let lastStep;
      for (let i = 0; i < maximumFrames && previousDistance > settings.waypointHorizontalToleranceMetres; i += 1) {
        const distance = horizontalDistance(feet, target);
        const stride = Math.min(walkStep, distance);
        lastStep = move([(target[0] - feet[0]) / distance * stride, 0,
          (target[2] - feet[2]) / distance * stride]);
        totalDistance += Math.hypot(lastStep.translation[0], lastStep.translation[2]);
        if (lastStep.grounded) groundedFrames += 1;
        walkedFrames += 1;
        minimumFeetY = Math.min(minimumFeetY, lastStep.localFeet[1]);
        maximumFeetY = Math.max(maximumFeetY, lastStep.localFeet[1]);
        const nextDistance = horizontalDistance(feet, target);
        stalled = previousDistance - nextDistance < walkStep * 0.01 ? stalled + 1 : 0;
        previousDistance = nextDistance;
        if (frames % 60 === 0) trace.push({ frame: frames, feet: rounded(lastStep.localFeet), grounded: lastStep.grounded });
        if (stalled >= 120 || lastStep.localFeet[1] < -5) break;
      }
      const localFeet = transform.inverse(feet);
      const horizontalError = horizontalDistance(feet, target);
      const verticalError = Math.abs(feet[1] - target[1]);
      const passed = horizontalError <= settings.waypointHorizontalToleranceMetres
        && verticalError <= settings.waypointVerticalToleranceMetres;
      legs.push({ waypoint: waypoint.id, targetLocalFeet: waypoint.position, actualLocalFeet: rounded(localFeet),
        frames: frames - frameStart, horizontalErrorMetres: round(horizontalError),
        verticalErrorMetres: round(verticalError), passed,
        ...(passed ? {} : { contacts: collisions(), lastStep }) });
      if (!passed) break;
    }
    return { check: name, passed: legs.length === waypoints.length - 1 && legs.every((leg) => leg.passed),
      waypointsExpected: waypoints.length, waypointsReached: 1 + legs.filter((leg) => leg.passed).length,
      simulatedSeconds: round(walkedFrames * DT), horizontalDistanceMetres: round(totalDistance),
      groundedFrameFraction: round(groundedFrames / Math.max(walkedFrames, 1)),
      minimumLocalFeetY: round(minimumFeetY), maximumLocalFeetY: round(maximumFeetY), legs, trace };
  }

  function barrier(name, start, aim) {
    spawn(start);
    let contacts = 0;
    const target = transform.point(aim);
    for (let i = 0; i < 240; i += 1) {
      const distance = horizontalDistance(feet, target);
      move([(target[0] - feet[0]) / distance * walkStep, 0, (target[2] - feet[2]) / distance * walkStep]);
      contacts += controller.numComputedCollisions();
    }
    const localFeet = transform.inverse(feet);
    const stoppedOnGallery = Math.sign(start[0]) * localFeet[0] > 4.2 && Math.abs(localFeet[1] - start[1]) < 0.12;
    return { check: name, passed: stoppedOnGallery && contacts > 0, startLocalFeet: start,
      intendedLocalTarget: aim, finalLocalFeet: rounded(localFeet), contacts, finalContacts: collisions() };
  }

  function atriumDrop() {
    const start = [0, 6, 10];
    spawn(start, false);
    const trace = [];
    let reachedGroundAt = null;
    for (let i = 0; i < 240; i += 1) {
      const step = move();
      if (i % 15 === 0) trace.push({ seconds: round(i * DT), feet: rounded(step.localFeet), grounded: step.grounded });
      if (step.localFeet[1] < 0.12 && step.grounded && reachedGroundAt === null) reachedGroundAt = round((i + 1) * DT);
    }
    const localFeet = transform.inverse(feet);
    return { check: 'atrium void permits a fall to the authored ground floor',
      passed: reachedGroundAt !== null && Math.abs(localFeet[1]) < 0.12,
      startLocalFeet: start, finalLocalFeet: rounded(localFeet), reachedGroundAtSeconds: reachedGroundAt, trace };
  }

  function supportRay(localPoint) {
    const origin = transform.point(localPoint);
    const result = world.castRay(new RAPIER.Ray(vector(origin), { x: 0, y: -1, z: 0 }),
      30, true, RAPIER.QueryFilterFlags.EXCLUDE_SENSORS, undefined, character);
    return result ? { role: roleByHandle.get(result.collider.handle),
      point: rounded(transform.inverse([origin[0], origin[1] - result.toi, origin[2]])) } : null;
  }

  return { world, transform, walkRoute, barrier, atriumDrop, supportRay };
}

const originalScale = review.placement.size.map((v, i) => v / asset.size[i]);
const placements = [
  { name: 'review placement', position: review.placement.position, yaw: review.placement.yaw, scale: originalScale },
  { name: 'translated and rotated placement', position: [123.5, 3.25, -211.75],
    yaw: 37, scale: originalScale },
  { name: 'translated rotated and nonuniformly scaled placement', position: [123.5, 3.25, -211.75],
    yaw: 37, scale: originalScale.map((v, i) => v * [1.08, 1.03, 0.96][i]) },
];
const results = [];
for (const placement of placements) {
  const started = performance.now();
  const scene = createScene(placement);
  const sceneReady = performance.now();
  const checks = [];
  for (const [name, points] of [
    ['south entry ascent galleries bridges descent and exit without teleporting', southRoundTrip],
    ['north entry through both door lines', requiredRoute('north-entry')],
  ]) {
    const result = scene.walkRoute(name, points);
    checks.push(result);
    console.log(`${placement.name}: ${result.passed ? 'PASS' : 'FAIL'} ${name} (${result.waypointsReached}/${result.waypointsExpected} waypoints)`);
  }
  checks.push(scene.barrier('east upper gallery glass stops a walking capsule', [5.5, 5.5, 10], [0, 5.5, 10]));
  checks.push(scene.barrier('west upper gallery glass stops a walking capsule', [-5.5, 5.5, 10], [0, 5.5, 10]));
  checks.push(scene.atriumDrop());
  const supports = [[4, 2, 70], [4, 2, -70], [5.5, 7, 10], [-5.5, 7, 10], [0, 7, 10]]
    .map((origin) => ({ origin, hit: scene.supportRay(origin) }));
  checks.push({ check: 'placement transforms keep apron galleries and atrium support aligned',
    passed: supports.every(({ origin, hit }) => hit?.role === 'floor'
      && Math.abs(hit.point[1] - (Math.abs(origin[0]) === 5.5 ? 5.5 : 0)) < 0.002), supports });
  results.push({ placement, sceneBuildSeconds: round((sceneReady - started) / 1000),
    replayWallClockSeconds: round((performance.now() - sceneReady) / 1000), checks });
  scene.world.free();
}

// A tiny procedural floor isolates old JS controller numerical behavior from
// authored mall topology if a transformed-floor traversal stalls. It is not a
// replacement mall collider, and cannot turn a failed mall check into a pass.
const planarControl = { role: 'floor',
  vertices: [[-23, 5.5, -64], [-23, 5.5, 64], [23, 5.5, 64], [23, 5.5, -64]],
  indices: [[0, 1, 2], [0, 2, 3]] };
const diagnosticControls = [];
for (const placement of placements) {
  const scene = createScene(placement, [planarControl]);
  const check = scene.walkRoute('procedural planar floor control', upperGallery);
  diagnosticControls.push({ placement, check });
  console.log(`${placement.name}: ${check.passed ? 'PASS' : 'FAIL'} procedural planar floor control (${check.waypointsReached}/${check.waypointsExpected} waypoints)`);
  scene.world.free();
}

const checks = results.flatMap((result) => result.checks);
const report = {
  format: 'avensky-shopping-mall-local-rapier-verification', version: 1,
  createdAt: new Date().toISOString(), passed: checks.every((check) => check.passed),
  checksPassed: checks.filter((check) => check.passed).length, checksTotal: checks.length,
  verificationLevel: 'Actual local Rapier JS capsule/controller replay. This is not authoritative Rust-server, browser, multiplayer, or physical-phone verification.',
  rapierJavaScriptVersion: RAPIER.version(), authoritativeServerRapierVersion: '0.22',
  collisionFile: path.basename(collisionPath), collisionSha256: digest(collisionBytes), collisionBytes: collisionBytes.length,
  reviewSha256: digest(reviewBytes), assetId: asset.id, meshShapes: asset.colliders.length,
  vertices: asset.colliders.reduce((n, mesh) => n + mesh.vertices.length, 0),
  triangles: asset.colliders.reduce((n, mesh) => n + mesh.indices.length, 0),
  sourceSettings: ['avenlab-server/src/hub.rs', 'avenlab-server/src/physics.rs',
    'https://github.com/dimforge/rapier/blob/v0.22.0/src/control/character_controller.rs'],
  settings,
  limitations: [
    'The installed Rapier JS package is 0.12.0; the authoritative Rust server uses 0.22.',
    'Rust relative contact offset and ground snap are converted using the full 1.62 metre capsule Y extent.',
    'The JS trimesh constructor has no exposed FIX_INTERNAL_EDGES option; the Rust loader enables that flag.',
    'No mesh broadphase chunks, browser renderer, networked players, or physical phones are exercised here.',
    'Each independent check spawns once; every waypoint of a route uses continuous controller movement with no teleport, upward input, or jump.',
  ],
  results,
  diagnosticControls,
};
await mkdir(path.dirname(reportPath), { recursive: true });
await writeFile(reportPath, `${JSON.stringify(report, null, 2)}\n`);
console.log(JSON.stringify({ passed: report.passed, checksPassed: report.checksPassed,
  checksTotal: report.checksTotal, collisionSha256: report.collisionSha256, report: reportPath }));
process.exitCode = report.passed ? 0 : 1;
