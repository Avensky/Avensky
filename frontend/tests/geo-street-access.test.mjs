import assert from "node:assert/strict";
import test from "node:test";
import RAPIER from "@dimforge/rapier3d-compat";
import { makeWorld } from "./fixtures/threeCityCollisionWorld.mjs";
import { buildDrivingMap } from "../src/navigation/lanes/drivingLanes.ts";
import { emptyLayout, layoutJSON, makePieceObject, parseLayoutText } from "../src/worldBuilder/document/layoutDocument.ts";
import { placeSceneKit } from "../src/worldBuilder/generation/sceneKits.ts";
import { streetAccessKits } from "../src/worldBuilder/generation/streetAccess.ts";
import { roadProfile } from "../src/worldBuilder/roads/roadProfiles.ts";

await RAPIER.init();
const close = (a, b) => assert.ok(Math.abs(a - b) < .001, a + " != " + b);

for (const {id, lanes} of streetAccessKits) {
  const profile = roadProfile("section-street-" + lanes);
  const span = profile.piece.size[2];
  test(id + " snaps at both ends without changing the project or adding car lanes on paths", () => {
    for (const side of [-1, 1]) {
      const road = makePieceObject(profile.piece, "existing", "Street", [0, 4, 0], 0);
      const base = {...emptyLayout("streets"), objects: [road]};
      const before = structuredClone(base);
      const placed = placeSceneKit(base, id, null, [.3, 4.5, side * span], 1, 2);
      assert.deepEqual(base, before);
      close(placed.origin[0], 0);
      close(placed.origin[1], 4 + profile.pavement);
      close(placed.origin[2], side * span);
      const saved = parseLayoutText(layoutJSON(placed.layout));
      const group = saved.groups.find(g => g.id === placed.groupId);
      assert.deepEqual(group.objectIds, saved.objects.slice(1).map(o => o.id));
      const graph = buildDrivingMap(saved.objects);
      assert.equal(graph.lanes.length, 2 * lanes);
      const joined = graph.lanes.filter(l => l.next.some(k => graph.lanes[k].road !== l.road));
      assert.equal(joined.length, lanes);
      const incompatible = lanes === 2 ? "street-access-4" : "street-access-2";
      const offset = [.3, 4.5, side * span];
      assert.deepEqual(placeSceneKit(base, incompatible, null, offset, 0, 2).origin, offset);
      const above = [.3, 8, side * span];
      assert.deepEqual(placeSceneKit(base, id, null, above, 0, 2).origin, above);
    }
  });

  test(id + " matches the roundabout pavement and both raised walks", () => {
    const circle = placeSceneKit(emptyLayout("circle"), "circle-"+lanes/2, null, [0,0,0]).layout;
    const arm = circle.objects.find(o => o.name === "Roundabout approach" && o.yaw === 90);
    const end = arm.position[0] + arm.size[2]/2;
    const placed = placeSceneKit(circle, id, null, [end+span/2+.25,.3,.5], 89, 2);
    close(placed.origin[0], end+span/2);
    close(placed.origin[1], 0);
    const world = makeWorld(placed.layout);
    try {
      for (const dx of [-.05,.05]) for (const side of [-1,1]) {
        for (const offset of [.2,1.3,2.4]) {
          const point = {x:end+dx,y:1,z:side*(profile.width/2+offset)};
          const hit = world.castRay(new RAPIER.Ray(point,{x:0,y:-1,z:0}),2,true);
          assert.ok(hit);
          close(hit.toi,.85);
        }
      }
    } finally {
      world.free();
    }
  });

  test(id + " retains a level entrance across the bike track and sidewalk into the rear alley", () => {
    const origin = [125, 8, -37], yaw = 37;
    const {layout} = placeSceneKit(emptyLayout("access"), id, null, origin, yaw);
    const saved = parseLayoutText(layoutJSON(layout));
    const world = makeWorld(saved);
    const a = yaw * Math.PI / 180, c = Math.cos(a), s = Math.sin(a);
    const edge = profile.width / 2;
    const surface = (x, z, height) => {
      const point = {x: origin[0]+x*c+z*s, y: origin[1]+1, z: origin[2]+z*c-x*s};
      const hit = world.castRayAndGetNormal(new RAPIER.Ray(point, {x:0,y:-1,z:0}), 2, true);
      assert.ok(hit, "missing pavement at "+[x,z]);
      close(hit.toi, 1-height);
      assert.ok(hit.normal.y > .99);
    };
    try {
      for (const z of [-3, 0, 3])
        for (let i = 0; i < 120; i++) surface(edge-1+(i+.5)*27.8/120,z,0);
      for (let z = -span/2+.1; z < span/2; z += .31) {
        surface(edge+3.5,z,0);
        surface(-edge-3.5,z,0);
        surface(-edge-1.3,z,.15);
        surface(edge+1.3,z,.15*Math.max(0,Math.min(1,(Math.abs(z)-3.2)/2)));
        surface(edge+23.6,z,0);
      }
      const bays = saved.objects.filter(o => o.piece === "parking-bay");
      assert.equal(bays.length, 8);
      for (const bay of bays) {
        const dx = bay.position[0]-origin[0], dz = bay.position[2]-origin[2];
        const x = dx*c-dz*s, z = dx*s+dz*c;
        assert.ok(Math.abs(z)-bay.size[2]/2 >= 3.2);
        assert.equal(bay.solid, false);
        surface(x,z,0);
      }
    } finally {
      world.free();
    }
  });
}
