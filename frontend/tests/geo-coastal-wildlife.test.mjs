import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { InstancedMesh, Matrix4, Mesh, MeshStandardMaterial } from "three";
import test from "node:test";
import { anchovyGeometry, baitfishPose, bottlenoseGeometry, dolphinPose, kelpSchool, laJollaPod, schoolCourse } from "../src/world/coastalWildlife.ts";
import { swellHeight } from "../src/world/coastalWaves.ts";
import { weatherSchedule } from "../src/world/weather.ts";
import { ground } from "../src/worldBuilder/generation/miniSanDiegoGeo.ts";

const installed = new URL("../../avenlab-server/src/assets/blocks/mini_san_diego_colliders.json", import.meta.url);
const { objects } = JSON.parse(readFileSync(installed, "utf8")).authored_layout;
const water = objects.filter(o => o.id.startsWith("sd-water-") && o.piece === "coastal-water-visual");

test("La Jolla swimmers follow separate tracks inside the installed Pacific tiles and above the surveyed shelf", () => {
  for (let t = 0; t < weatherSchedule; t += .51) {
    const poses = laJollaPod.members.map((_, i) => dolphinPose(i, t, t));
    for (const [i, pose] of poses.entries()) {
      const {x,y,z} = pose;
      assert.ok(water.some(({ position, size }) => Math.abs(x - position[0]) < size[0]/2 && Math.abs(z - position[2]) < size[2]/2));
      assert.ok(y - ground(x,z) > .58, `swimmer ${i} at time ${t}`);
      for (const other of poses.slice(i+1)) assert.ok(Math.hypot(x-other.x,z-other.z) > 1.6);
    }
  }
});

test("breaths clear the native wave at different times, submerge between rolls, and point along travel", () => {
  const seen = [], submerged = [];
  for (const [i] of laJollaPod.members.entries()) {
    const positions = [];
    for (let t=0; t<=60; t+=.25) {
      const p = dolphinPose(i, t, 1140), next = dolphinPose(i, t+.001, 1140);
      const h = p.y - swellHeight(p.x, p.z, 1140);
      if (h>.04) seen[i] = true;
      if (h< -1.2) submerged[i] = true;
      assert.ok(Math.abs(p.pitch)<.77);
      const dx = next.x-p.x, dz = next.z-p.z;
      assert.ok((dx*Math.sin(p.yaw)+dz*Math.cos(p.yaw))/Math.hypot(dx,dz) > .999);
      positions.push(h);
    }
    assert.ok(positions.filter(h=>h < -.90).length > positions.length*.40);
  }
  assert.equal(seen.filter(Boolean).length, 3);
  assert.equal(submerged.filter(Boolean).length, 3);
  const a = dolphinPose(0, 1140, 1140), b = dolphinPose(2, 1140, 1140);
  assert.ok(a.y-a.surface > .06 && b.y-b.surface < -.9);
  const wet = dolphinPose(0, 1140, 885);
  assert.equal(wet.x, a.x);
  assert.equal(wet.z, a.z);
  assert.notEqual(wet.y, a.y);
});

test("shared dolphin mesh carries a swept dorsal, a beak, paired flukes and a tail-only vertical stroke", () => {
  const g = bottlenoseGeometry();
  const vertices = g.getAttribute("position"), normal = g.getAttribute("normal"), stroke = g.morphAttributes.position[0];
  assert.ok(g.index.count/3 < 1250);
  let dorsal=0, rostrum=0, port=0, starboard=0;
  for (let i=0; i<vertices.count; i++) {
    const x=vertices.getX(i), y=vertices.getY(i), z=vertices.getZ(i);
    assert.ok(Number.isFinite(normal.getX(i)+normal.getY(i)+normal.getZ(i)));
    if (z<0 && y>.68 && Math.abs(x)<.08) dorsal++;
    if (z>1.1 && Math.abs(y)<.10) rostrum++;
    if (z< -1.3 && x<-.38) port++;
    if (z< -1.3 && x>.38) starboard++;
    if (z>=-.38) assert.equal(stroke.getY(i),0);
    if (z< -1.40) assert.ok(stroke.getY(i)>.24);
    assert.equal(stroke.getX(i),0);
    assert.equal(stroke.getZ(i),0);
  }
  assert.ok(dorsal && rostrum && port && starboard);
  g.dispose();
});

test("all 36 baitfish stay between the La Jolla shelf and the lowest swells on their periodic course", () => {
  const tile = water.find(({position,size}) => Math.abs(position[0]-kelpSchool.x)+5 < size[0]/2 &&
    Math.abs(position[2]-kelpSchool.z)+5 < size[2]/2);
  assert.ok(tile);
  assert.equal(kelpSchool.count, 36);
  for (let t = 0; t < weatherSchedule; t += .94) {
    const course = schoolCourse(t), wave = swellHeight(course.x, course.z, t);
    for (let i = 0; i < kelpSchool.count; i++) {
      const p = baitfishPose(i, t, course, wave);
      assert.ok(Math.abs(p.x-tile.position[0]) < tile.size[0]/2 && Math.abs(p.z-tile.position[2]) < tile.size[2]/2);
      const finClearance = .038 * p.scale;
      assert.ok(p.y - finClearance - ground(p.x, p.z) > .85);
      assert.ok(swellHeight(p.x, p.z, t) - p.y - finClearance > .2);
      assert.ok(Math.abs(p.yaw - course.yaw) < .13);
      assert.ok(Math.hypot(p.x-kelpSchool.x, p.z-kelpSchool.z) < 4.5);
    }
  }
});

test("one batch carries independent moving tails, a forked caudal silhouette and silver lateral color", () => {
  const geometry = anchovyGeometry(), material = new MeshStandardMaterial({ vertexColors: true });
  const batch = new InstancedMesh(geometry, material, kelpSchool.count), swimmer = new Mesh(geometry, material);
  const course = schoolCourse(1140), wave = swellHeight(course.x,course.z,1140);
  const values = new Set(), transforms = new Set();
  const position = geometry.getAttribute("position"), colors = geometry.getAttribute("color");
  assert.ok(geometry.index.count/3 < 220);
  let upper=false, lower=false, stripe=false;
  for (let i = 0; i < position.count; i++) {
    if (position.getZ(i) < -.10) {
      if (position.getY(i) > .02) upper = true;
      if (position.getY(i) < -.02) lower = true;
      assert.ok(geometry.morphAttributes.position[0].getX(i)>.020);
    }
    if (position.getX(i)>.010 && colors.getY(i)>.75) stripe = true;
  }
  assert.ok(upper && lower && stripe);
  for (let i = 0; i < batch.count; i++) {
    const p = baitfishPose(i, 1140, course, wave);
    batch.setMatrixAt(i, new Matrix4().makeTranslation(p.x, p.y, p.z));
    swimmer.morphTargetInfluences[0] = p.tail;
    batch.setMorphAt(i, swimmer);
    values.add(Math.round(100*p.tail));
    transforms.add([p.x,p.y,p.z].join());
  }
  assert.ok(values.size>20);
  assert.equal(transforms.size,batch.count);
  assert.equal(batch.morphTexture.image.height,batch.count);
  batch.dispose();
  geometry.dispose();
  material.dispose();
});
