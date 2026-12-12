// Resolve the museum capture station and public terrain texture from the tested build.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { compareBlockCaptures } from "./block_capture_pair.mjs";

const root = fileURLToPath(new URL("../../", import.meta.url));
const mapPath = "avenlab-server/src/assets/blocks/mini_san_diego_colliders.json";
const driverCamera = "FIRST_PERSON";
const texturePath = "frontend/src/assets/worlds/mini-san-diego-satellite.webp";

function angleDifference(a, b) {
  return Math.atan2(Math.sin(a - b), Math.cos(a - b));
}

export function museumPavement(road) {
  // The authored collider gives the first box of an excavated road its pavement tag.
  const part = road?.parts?.[0];
  assert.ok(road?.piece === "excavated-road" && road.solid && !road.model && !road.road
    && part?.shape === "box" && part.solid !== false, "review the museum pavement collider");
  const yaw = road.yaw * Math.PI / 180;
  const x = part.position[0] * road.size[0];
  const z = part.position[2] * road.size[2];
  return {
    centerX: road.position[0] + Math.cos(yaw) * x + Math.sin(yaw) * z,
    centerZ: road.position[2] - Math.sin(yaw) * x + Math.cos(yaw) * z,
    width: part.size[0] * road.size[0], depth: part.size[2] * road.size[2], yawDegrees: road.yaw,
  };
}

function onPavement(position, pavement) {
  const yaw = pavement.yawDegrees * Math.PI / 180;
  const x = position[0] - pavement.centerX;
  const z = position[2] - pavement.centerZ;
  return Math.abs(x * Math.cos(yaw) - z * Math.sin(yaw)) <= pavement.width / 2
    && Math.abs(x * Math.sin(yaw) + z * Math.cos(yaw)) <= pavement.depth / 2;
}

export function museumTarget(revision) {
  assert.match(revision, /^[0-9a-f]{40}$/, "supply the full tested commit SHA");
  const blob = path => execFileSync("git", ["show", revision + ":" + path], { cwd: root, maxBuffer: 32 * 1024 * 1024 });
  const map = JSON.parse(blob(mapPath));
  assert.equal(map.map_id, "mini_san_diego");
  const spawn = map.authored_layout.spawns.find(item => item.id === "spawn-red-1");
  const road = map.authored_layout.objects.find(item => item.id === "sd-city-embarcadero-road-11");
  const pavement = museumPavement(road);
  assert.ok(spawn && onPavement(spawn.position, pavement),
    "museum road or adjacent red spawn changed; review the capture station");
  const texture = blob(texturePath);
  assert.equal(texture.toString("ascii", 0, 4), "RIFF", "expected a checked-in WebP");
  assert.equal(texture.toString("ascii", 8, 12), "WEBP");
  return { revision, map: map.map_id, road: road.id, pavement, spawn: spawn.id, position: spawn.position,
    camera: driverCamera, spawnYawDegrees: spawn.yaw, horizontalToleranceM: 3, verticalToleranceM: 2,
    headingToleranceDegrees: 5, texturePath, fileBytes: texture.length,
    textureSha256: createHash("sha256").update(texture).digest("hex") };
}

export function compareMuseumCaptures(cold, warm, pair, target) {
  const result = compareBlockCaptures(cold, warm, pair);
  assert.equal(result.revision, target.revision, "capture build differs from museum target");
  assert.equal(result.map, target.map, "capture map differs from museum target");
  assert.equal(result.textureSha256, target.textureSha256, "expected the museum terrain texture digest");
  for (const [archive, side] of [[cold, pair.cold], [warm, pair.warm]]) {
    assert.equal(side.texture.decodedBodySize, target.fileBytes, "museum texture response size differs from the build artifact");
    if (side.texture.cachedBodySha256 !== undefined)
      assert.equal(side.texture.cachedBodySha256, target.textureSha256, "cached texture digest differs from the build artifact");
    const run = archive.runs.find(run => run.id === side.runId);
    assert.equal(run.settings.camera, driverCamera, "museum capture requires the first-person driver view");
    assert.equal(run.settings.editor, false, "museum capture requires the editor to be closed");
    for (const location of [run.startLocation, ...run.timeline.map(point => point.location), run.endLocation]) {
      assert.ok(Math.hypot(location.position[0] - target.position[0], location.position[2] - target.position[2])
        <= target.horizontalToleranceM, "capture outside the museum station");
      assert.ok(onPavement(location.position, target.pavement), "capture outside the museum pavement");
      assert.ok(Math.abs(location.position[1] - target.position[1]) <= target.verticalToleranceM,
        "capture outside the museum level");
      assert.ok(Math.abs(angleDifference(location.yaw, target.spawnYawDegrees * Math.PI / 180))
        <= target.headingToleranceDegrees * Math.PI / 180, "capture faces away from the museum view");
    }
  }
  const verifiedCachedBodies = [pair.cold, pair.warm].filter(side => side.texture.cachedBodySha256 === target.textureSha256).length;
  return { ...result, target, verifiedCachedBodies };
}

if (import.meta.main) {
  const [revision, ...paths] = process.argv.slice(2);
  assert.ok(paths.length === 0 || paths.length === 3, "usage: node scripts/assets/museum_block_capture.mjs REV [cold.json warm.json pair.json]");
  const target = museumTarget(revision ?? "");
  const files = await Promise.all(paths.map(async path => JSON.parse(await readFile(path, "utf8"))));
  console.log(JSON.stringify(files.length ? compareMuseumCaptures(...files, target) : target, null, 2));
}
