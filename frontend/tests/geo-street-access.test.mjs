import assert from "node:assert/strict";
import test from "node:test";
import RAPIER from "@dimforge/rapier3d-compat";
import { makeWorld } from "./fixtures/threeCityCollisionWorld.mjs";
import { buildDrivingMap } from "../src/navigation/lanes/drivingLanes.ts";
import { lanePath, routePoints } from "../src/navigation/lanes/laneRoute.ts";
import { emptyLayout, layoutJSON, makePieceObject, parseLayoutText } from "../src/worldBuilder/document/layoutDocument.ts";
import { terrainPatch } from "../src/worldBuilder/document/terrainGrid.ts";
import { colliderBox } from "../src/worldBuilder/generation/excavation.ts";
import { placeSceneKit, reusableSceneGroups } from "../src/worldBuilder/generation/sceneKits.ts";
import { shop } from "../src/worldBuilder/generation/cityParcels.ts";
import { streetAccessKits } from "../src/worldBuilder/generation/streetAccess.ts";
import { circleKits } from "../src/worldBuilder/generation/roundabouts.ts";
import { profilePoint, roadProfile } from "../src/worldBuilder/roads/roadProfiles.ts";

await RAPIER.init();
for (const [direction, from, socket, to] of [
  ["east entry to N1 street", 49, 76, 133],
  ["N1 return street to east exit", 132, 77, 48],
]) test(`saved Canyon T ${direction} keeps each BRZ wheel within the 5 mm ring join tolerance`, async t => {
  const { junctionBlockLayout } = await import("./fixtures/junctionBlock.mjs");
  const layout = parseLayoutText(junctionBlockLayout());
  const map = buildDrivingMap(layout.objects);
  const route = lanePath(map, { lane: from, t: .5 }, { lane: to, t: .5 });
  assert.ok(route?.includes(socket), "route must cross the south socket");
  const midpoint = ({ start, end }) => ({
    x: (start.x + end.x)/2, y: (start.y + end.y)/2, z: (start.z + end.z)/2,
  });
  const points = routePoints(map, route, midpoint(map.lanes[from]), midpoint(map.lanes[to]));
  const world = makeWorld(layout);
  try {
    // Stock BRZ axle offsets and half tracks in metres.
    for (const [along, halfTrack] of [[1.38, .84], [-1.22, .89]]) for (const across of [-halfTrack, halfTrack]) {
      let worst = 0;
      let previous;
      const joins = new Set();
      for (let i = 1; i < points.length; i++) {
        const a = points[i-1], b = points[i];
        const dx = b.x-a.x, dz = b.z-a.z, length = Math.hypot(dx, dz);
        if (!length) continue;
        const steps = Math.ceil(length/.025);
        for (let j = 0; j <= steps; j++) {
          const x = a.x+dx*j/steps+(dx*along+dz*across)/length;
          const z = a.z+dz*j/steps+(dz*along-dx*across)/length;
          const hit = world.castRay(new RAPIER.Ray({x, y: 5, z}, {x: 0, y: -1, z: 0}), 2, true);
          assert.ok(hit, "missing wheel support on the saved block");
          assert.ok(Math.abs(5 - hit.toi - 4) <= .005, "wheel left the level pavement at " + JSON.stringify({x, z}));
          const name = hit.collider.parent().userData.name;
          if (previous && name !== previous.name && [previous.name, name].includes("Circulating lane 1")) {
            joins.add(previous.name+" → "+name);
            worst = Math.max(worst, Math.abs(hit.toi-previous.toi));
          }
          previous = { name, toi: hit.toi };
        }
      }
      assert.ok(joins.has("Yield entry 1 → Circulating lane 1") && joins.has("Circulating lane 1 → Exit 1"), [...joins].join(", "));
      t.diagnostic(`axle ${along} m, lateral ${across} m: largest ring step ${(worst*1000).toFixed(2)} mm`);
      assert.ok(worst <= .005, `ring join step ${worst} m`);
    }
  } finally { world.free(); }
});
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
      // The prop copier must not bypass street socket or access validation.
      assert.ok(!reusableSceneGroups(saved).some(entry => entry.id === group.id));
      assert.throws(() => placeSceneKit(saved, "group:" + group.id, null, placed.origin), /saved group of props/);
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

const draftWith = (...objects) => ({...emptyLayout("access-check"), objects});
const wall = (x, y, z) => colliderBox("Fence", "wall", [x,y,z], [.2,2,.2]);
const localKit = "street-access-2";
const localEdge = roadProfile("section-street-2").width / 2;

// Mid-lane witnesses on the saved Canyon T, approaching from the east
// and leaving by the south socket. Neither lies on the straight arm or ring.
for (const [lane,x,z] of [["Yield entry",116.476,579.864],["Exit",103.196,566.960]]) {
  test("Junction Block checks a saved obstruction in the " + lane + " connector", async () => {
    const {blockId,emptyJunctionBlock,placements}=await import("./fixtures/junctionBlock.mjs");
    const [junction]=placements;
    const preview=layout=>placeSceneKit(layout,junction.kit,blockId,junction.cursor,0,2);
    const saved=parseLayoutText(layoutJSON({...emptyJunctionBlock(),objects:[wall(x,4,z)]}));
    const before=layoutJSON(saved);
    assert.throws(()=>preview(saved),new RegExp(lane+".*Fence","i"));
    assert.equal(layoutJSON(saved),before);
    saved.objects[0].position[1]+=4;
    assert.doesNotThrow(()=>preview(saved));
  });
}

test("Canyon T keeps its curved approach shoulder clear of saved posts", async () => {
  const {blockId, emptyJunctionBlock, placements} = await import("./fixtures/junctionBlock.mjs");
  const [junction] = placements;
  // Interior of the paved shoulder between the east yield lane and the curb return.
  for (const yaw of [0, 37]) {
    const a = yaw * Math.PI / 180;
    const [cx, y, cz] = junction.cursor;
    const dx = 119.571 - cx, dz = 578.837 - cz;
    const post = wall(cx + dx*Math.cos(a) + dz*Math.sin(a), y, cz - dx*Math.sin(a) + dz*Math.cos(a));
    const saved = parseLayoutText(layoutJSON({...emptyJunctionBlock(), objects:[post]}));
    const before = layoutJSON(saved);
    const preview = () => placeSceneKit(saved, junction.kit, blockId, junction.cursor, yaw, 2);
    assert.throws(preview, /Approach shoulder.*Fence/i);
    assert.equal(layoutJSON(saved), before);
    saved.objects[0].position[1] += 4;
    assert.doesNotThrow(preview);
  }
});

test("a saved post blocks the circulating lane between the east approach and south socket", async () => {
  const {blockId, emptyJunctionBlock, placements} = await import("./fixtures/junctionBlock.mjs");
  const junction = placements[0];
  const [x,y,z] = junction.cursor;
  const preview = layout => placeSceneKit(layout, junction.kit, blockId, junction.cursor, 0, 2);
  // A single-lane Canyon T has an inner radius of 12 m and a 3.65 m lane.
  const offset = (12 + 3.65/2) / Math.sqrt(2);
  const saved = parseLayoutText(layoutJSON({...emptyJunctionBlock(), objects:[wall(x+offset,y,z-offset)]}));
  const before = layoutJSON(saved);
  assert.throws(() => preview(saved), /circulating lane.*Fence/i);
  assert.equal(layoutJSON(saved), before);
  saved.objects[0].position[1] += 4;
  assert.doesNotThrow(() => preview(saved));
});

test("Junction Block rejects a saved post in the inbound driving lane", async () => {
  const {blockId, emptyJunctionBlock, placements} = await import("./fixtures/junctionBlock.mjs");
  const [junction, street] = placements;
  const base = placeSceneKit(emptyJunctionBlock(), junction.kit, blockId, junction.cursor, 0, 2).layout;
  const post = wall(101.835, 4, 505);
  const saved = parseLayoutText(layoutJSON({...base, objects: [...base.objects, post]}));
  const before = layoutJSON(saved);
  const preview = () => placeSceneKit(saved, street.kit, blockId, street.cursor, 0, 2);
  assert.throws(preview, /carriageway.*Fence/i);
  assert.equal(layoutJSON(saved), before);
  saved.objects.at(-1).position[1] += 4;
  assert.doesNotThrow(preview);
});

test("Junction Block rejects a saved fence across the east roundabout approach", async () => {
  const {blockId, emptyJunctionBlock, placements} = await import("./fixtures/junctionBlock.mjs");
  const junction = placements[0];
  const preview = project => placeSceneKit(project, junction.kit, blockId, junction.cursor, 0, 2);
  const layout = preview(emptyJunctionBlock()).layout;
  const east = layout.objects.filter(o => o.name === "Roundabout approach")
    .sort((a,b) => b.position[0] - a.position[0])[0];
  const profile = roadProfile(east.piece);
  const position = profilePoint(east, profile, [profile.width / 4, profile.pavement, 0]);
  const saved = parseLayoutText(layoutJSON({...emptyJunctionBlock(), objects: [wall(...position)]}));
  const before = layoutJSON(saved);
  assert.throws(() => preview(saved), /carriageway.*Fence/i);
  assert.equal(layoutJSON(saved), before);
  saved.objects[0].position[1] += 4;
  assert.doesNotThrow(() => preview(saved));
});

test("street access checks the final snapped entrance and keeps a rejected project intact", () => {
  const profile = roadProfile("section-street-2");
  const road = makePieceObject(profile.piece, "existing", "Street", [0,-profile.pavement,-36], 0);
  const base = draftWith(road, wall(localEdge+.1,0,0));
  const before = structuredClone(base);
  assert.throws(() => placeSceneKit(base, localKit, null, [.5,0,0]), /carriageway.*Fence/i);
  assert.throws(() => placeSceneKit(base, localKit, null, [.5,0,0], 0, 2), /entrance.*Fence/i);
  assert.deepEqual(base, before);
});

test("a diagonal access kit checks the aisle, parking stalls and full alley on every street width", () => {
  const yaw = 37, a = yaw*Math.PI/180;
  for (const {id, lanes} of streetAccessKits) {
    const edge = roadProfile("section-street-"+lanes).width/2;
    const preview = (x,z) => placeSceneKit(draftWith(
      wall(20+x*Math.cos(a)+z*Math.sin(a),5,-7+z*Math.cos(a)-x*Math.sin(a))
    ), id, null, [20,5,-7], yaw);
    assert.throws(() => preview(edge+12,0), /entrance.*Fence/i);
    assert.throws(() => preview(edge+12,6), /parking.*Fence/i);
    assert.throws(() => preview(edge+25,17.9), /alley.*Fence/i);
    assert.doesNotThrow(() => preview(edge+19,12));
  }
});

test("saved alleys can touch end to end or back to back without sharing pavement", () => {
  const saved = parseLayoutText(layoutJSON(placeSceneKit(draftWith(),localKit,null,[0,0,0]).layout));
  const width = 2*(localEdge+26.8);
  assert.doesNotThrow(() => placeSceneKit(saved,localKit,null,[0,0,36]));
  assert.doesNotThrow(() => placeSceneKit(saved,localKit,null,[width,0,0],180));
  assert.throws(() => placeSceneKit(saved,localKit,null,[width-.1,0,0],180), /alley.*Service alley/i);
  assert.doesNotThrow(() => placeSceneKit(saved,localKit,null,[width-.1,5,0],180));
});

test("check solid parts instead of filling open gateways or counting decorations", () => {
  const x = localEdge+2;
  // The gate spans the walk. Only the two posts are solid. Start with
  // both posts touching the outer ends of the sidewalk.
  const gate = colliderBox("Gate","wall",[x,0,0],[1,4,40]);
  gate.parts = [-.475,.475].map(z => ({shape:"box",position:[0,.5,z],size:[1,1,.05]}));
  const paint = wall(x,0,0);
  paint.id = "paint"; paint.parts[0].solid = false;
  const preview = () => placeSceneKit(draftWith(gate,paint,wall(x,4,0)),localKit,null,[0,0,0]);
  assert.doesNotThrow(preview);
  gate.parts[0].position[2] = -.125;
  assert.throws(preview, /sidewalk.*Gate/i);
  gate.parts[0].position[2] = -.1;
  assert.throws(preview, /entrance.*Gate/i);
});

test("clip sloping pavement to the alley before checking headroom", () => {
  const preview = (low, high, yaw) => {
    const ramp = terrainPatch("slope","Ramp",[
      [[-1,low,-24],[1,low,-24]], [[-1,high,24],[1,high,24]],
    ], "#707070", "terrain-grid", "firm");
    ramp.position = [localEdge+23.6,low,0];
    ramp.yaw = yaw;
    return placeSceneKit(draftWith(ramp),localKit,null,[0,0,0]);
  };
  // No corner sits inside the kit. The middle of the ramp can still intrude.
  assert.throws(() => preview(-4,6,0), /alley.*Ramp/i);
  assert.doesNotThrow(() => preview(2.8,6,0));
  assert.throws(() => preview(2.8,6,90), /entrance.*Ramp/i);
});

test("flush ground permits access but an occupied traffic ribbon or raised curb blocks it", () => {
  const strip = terrainPatch("strip","Crossing",[
    [[0,0,-1],[0,0,1]], [[4,0,-1],[4,0,1]],
  ], "#707070", "terrain-grid", "firm");
  strip.position[0] += localEdge;
  const preview = () => placeSceneKit(draftWith(strip),localKit,null,[0,0,0]);
  assert.doesNotThrow(preview);
  strip.terrain.traffic = "two-way";
  assert.throws(preview, /entrance.*Crossing/i);
  delete strip.terrain.traffic;
  strip.position[1] = .15;
  assert.throws(preview, /entrance.*Crossing/i);
  strip.position[2] = 4.2;
  assert.throws(preview, /sidewalk.*Crossing/i);
  strip.position[2] = 19;
  assert.doesNotThrow(preview);
});

test("saved diagonal street kits can extend the same sidewalk and alley at either socket", () => {
  const yaw = 37, a = yaw*Math.PI/180, start = [12,9,-30];
  for (const {id,lanes} of streetAccessKits) {
    const layout = placeSceneKit(draftWith(), id, null, start, yaw).layout;
    const saved = parseLayoutText(layoutJSON(layout));
    for (const sign of [-1,1]) {
      const span = roadProfile("section-street-"+lanes).piece.size[2]*sign;
      const x = start[0]+span*Math.sin(a), z = start[2]+span*Math.cos(a);
      const joined = placeSceneKit(saved,id,null,[x+.2,9,z-.1],yaw+1,2);
      close(joined.origin[0],x);
      close(joined.origin[2],z);
      close(joined.yaw,yaw);
      assert.equal(parseLayoutText(layoutJSON(joined.layout)).groups.length,2);
    }
  }
});

test("only the part of a graded box over the alley counts toward clearance", () => {
  // The inner 6.3 m overhangs the alley. The far end is outside the site.
  for (const yaw of [0, 37, 180]) {
    const a = yaw*Math.PI/180, offset = localEdge+30.5;
    const preview = (bottom, rise) => {
      const slab = colliderBox("Grade","excavated-road",
        [offset*Math.cos(a), bottom, -offset*Math.sin(a)], [20,1,2], "#555555", yaw);
      slab.parts[0].rise = rise;
      return placeSceneKit(draftWith(slab),localKit,null,[0,0,0],yaw);
    };
    assert.doesNotThrow(() => preview(4,-4));
    assert.throws(() => preview(4,4), /alley.*Grade/i);
    assert.doesNotThrow(() => preview(-2,4));
    assert.throws(() => preview(-2,-4), /alley.*Grade/i);
    assert.throws(() => preview(3.9,3), /alley.*Grade/i);
  }
});

test("both walks and cycle tracks remain clear beyond the driveway on all street widths", () => {
  for (const {id,lanes} of streetAccessKits) {
    const edge = roadProfile("section-street-"+lanes).width/2;
    for (const yaw of [0,37,180]) for (const side of [-1,1]) {
      const a = yaw*Math.PI/180, c = Math.cos(a), s = Math.sin(a);
      const preview = (offset,z,h=0) => {
        const x = side*(edge+offset);
        const obstacle = colliderBox("Post","wall",[12+c*x+s*z,8+h,-30-s*x+c*z],[.2,2,.2],"#444444",yaw);
        return placeSceneKit(draftWith(obstacle),id,null,[12,8,-30],yaw);
      };
      assert.throws(() => preview(1.3,-12), /sidewalk.*Post/i);
      assert.throws(() => preview(3.5,17.99), /bike track.*Post/i);
      assert.doesNotThrow(() => preview(4.5,12));
      assert.doesNotThrow(() => preview(3.5,18.1));
      assert.doesNotThrow(() => preview(1.3,-12,3.2));
      assert.doesNotThrow(() => preview(3.5,12,-2));
    }
  }
});

test("saved opposing bike tracks may share an edge without sharing surface area", () => {
  const base = placeSceneKit(draftWith(),localKit,null,[0,0,0]).layout;
  const saved = parseLayoutText(layoutJSON(base)), before = structuredClone(saved);
  const distance = 2*(localEdge+4.4);
  const preview = shift => placeSceneKit(saved,localKit,null,[-distance+shift,0,0],180);
  assert.doesNotThrow(() => preview(0));
  assert.throws(() => preview(.1), /bike track.*Bike track/i);
  assert.deepEqual(saved,before);
});

for (const kit of circleKits) {
  test("saved "+kit.id+" roundabout accepts either lot orientation at every exposed approach", () => {
    const base = placeSceneKit(emptyLayout("circle"),kit.id,null,[145,8,-63],37).layout;
    const saved = parseLayoutText(layoutJSON(base));
    const arms = saved.objects.filter(o => o.name === "Roundabout approach");
    assert.equal(arms.length,kit.bearings.length);
    for (const arm of arms) for (const turn of [0,180]) {
      const profile = roadProfile(arm.piece);
      const [x,y,z] = profilePoint(arm,profile,[0,profile.pavement,profile.piece.size[2]]);
      const placed = placeSceneKit(saved,"street-access-"+(2*kit.lanes),null,[x+.2,y+.2,z],arm.yaw+turn+1,2);
      close(placed.origin[0],x);
      close(placed.origin[1],y);
      close(placed.origin[2],z);
      close(Math.cos((placed.yaw-arm.yaw-turn)*Math.PI/180),1);
      const layout = parseLayoutText(layoutJSON(placed.layout));
      const group = layout.groups.find(g => g.id === placed.groupId);
      const street = layout.objects.find(o => o.piece === arm.piece && group.objectIds.includes(o.id));
      checkApproach(layout,arm,street,kit,turn);
    }
  });
}

function checkApproach(layout,arm,street,kit,turn) {
  const {lanes} = buildDrivingMap(layout.objects);
  const label = kit.id+" approach "+arm.yaw+" lot rotation "+turn;
  for (const [from,to] of [[arm,street],[street,arm]]) {
    const joined = lanes.filter(l => l.road === from.id && l.next.some(i => lanes[i].road === to.id));
    assert.equal(joined.length,kit.lanes,label+" lanes from "+from.id);
  }
  checkApproachPaths(layout,arm,roadProfile(arm.piece),label);
}

for (const kit of circleKits) {
  test(kit.id+" roundabout arms snap back to either end of a saved street with parking", () => {
  const center = [145,8,-63], yaw = 37;
    const circle = placeSceneKit(draftWith(),kit.id,null,center,yaw).layout;
    const arms = circle.objects.filter(o => o.name === "Roundabout approach");
    assert.equal(arms.length,kit.bearings.length);
    for (const arm of arms) for (const turn of [0,180]) {
      const profile = roadProfile(arm.piece);
      const site = profilePoint(arm,profile,[0,profile.pavement,profile.piece.size[2]]);
      const access = placeSceneKit(draftWith(),"street-access-"+(2*kit.lanes),null,site,arm.yaw+turn);
      const saved = parseLayoutText(layoutJSON(access.layout));
      const street = saved.objects.find(o => o.piece === arm.piece);
      const placed = placeSceneKit(saved,kit.id,null,[145.2,8.2,-63],yaw+1,2);
      placed.origin.forEach((value,i) => close(value,center[i]));
      close(Math.cos((placed.yaw-yaw)*Math.PI/180),1);
      const layout = parseLayoutText(layoutJSON(placed.layout));
      assert.deepEqual(layout.objects.slice(0,saved.objects.length),saved.objects);
      const joined = layout.objects.find(o => o.name === arm.name && Math.abs(o.yaw-arm.yaw)<.001);
      assert.ok(joined,kit.id+" missing approach "+arm.yaw);
      checkApproach(layout,joined,street,kit,turn);
    }
  });
}

test("reverse placement checks both sidewalks of the snapped Y and keeps the saved lot intact", () => {
  const center = [145,8,-63], yaw = 37;
  const circle = placeSceneKit(draftWith(),"circle-y",null,center,yaw).layout;
  const arms = circle.objects.filter(o => o.name === "Roundabout approach");
  const profile = roadProfile(arms[0].piece);
  const site = profilePoint(arms[0],profile,[0,profile.pavement,profile.piece.size[2]]);
  const lot = placeSceneKit(draftWith(),localKit,null,site,arms[0].yaw).layout;
  for (const arm of arms) for (const side of [-1,1]) {
    const [x,y,z] = profilePoint(arm,profile,[side*(profile.width/2+2.4),profile.pavement,17]);
    const saved = parseLayoutText(layoutJSON({...lot,objects:[...lot.objects,wall(x,y,z)]}));
    const before = structuredClone(saved);
    // Separate the mouths by 1.5 m before snapping. The post by the
    // attached socket is then beyond the end of the new sidewalk.
    const a = arms[0].yaw*Math.PI/180;
    const requested = [center[0]-1.5*Math.sin(a),center[1],center[2]-1.5*Math.cos(a)];
    const preview = () => placeSceneKit(saved,"circle-y",null,requested,yaw,2);
    if (arm === arms[0]) assert.doesNotThrow(() => placeSceneKit(saved,"circle-y",null,requested,yaw));
    assert.throws(preview,/sidewalk.*Fence/i);
    assert.deepEqual(saved,before);
    saved.objects.at(-1).position[1] += 5;
    assert.doesNotThrow(preview);
  }
});

test("roundabout preview checks curved walks without reserving the open side of a bend", () => {
  const center=[145,8,-63],yaw=37;
  const reference=placeSceneKit(draftWith(),"circle-y",null,center,yaw).layout;
  const walk=reference.objects.find(o=>o.name==="Curved outer sidewalk");
  const {columns,points}=walk.terrain;
  const rows=points.length/columns,row=Math.floor(rows*.58);
  const worldPoint=point=>{
    const local=point.map((value,axis)=>value*walk.size[axis]);
    const a=walk.yaw*Math.PI/180,c=Math.cos(a),s=Math.sin(a);
    return [walk.position[0]+c*local[0]+s*local[2],walk.position[1]+local[1],
      walk.position[2]-s*local[0]+c*local[2]];
  };
  const ends=[worldPoint(points[row*columns]),worldPoint(points[row*columns+2])];
  const blocked=ends[0].map((value,axis)=>(value+ends[1][axis])/2);
  const dx=blocked[0]-center[0],dz=blocked[2]-center[2],length=Math.hypot(dx,dz);
  const inside=[blocked[0]-4*dx/length,blocked[1],blocked[2]-4*dz/length];
  const obstructed=draftWith(wall(blocked[0],center[1],blocked[2]));
  const before=structuredClone(obstructed);
  assert.throws(()=>placeSceneKit(obstructed,"circle-y",null,center,yaw),/sidewalk.*Fence/i);
  assert.deepEqual(obstructed,before);
  const canopy=wall(blocked[0],center[1]+3.08,blocked[2]);
  assert.throws(()=>placeSceneKit(draftWith(canopy),"circle-y",null,center,yaw),/sidewalk headroom/i);
  canopy.position[1]=center[1]+3.16;
  assert.doesNotThrow(()=>placeSceneKit(draftWith(canopy),"circle-y",null,center,yaw));
  const roof=terrainPatch("awning","Stone awning",[-.2,.2].map(dz=>[-.2,.2].map(dx=>
    [blocked[0]+dx,center[1]+3.08,blocked[2]+dz])),"#555555","terrain-grid","firm");
  assert.throws(()=>placeSceneKit(draftWith(roof),"circle-y",null,center,yaw),/sidewalk.*Stone awning/i);
  roof.position[1]+=.08;
  assert.doesNotThrow(()=>placeSceneKit(draftWith(roof),"circle-y",null,center,yaw));
  const crossing=wall(blocked[0],center[1],blocked[2]);
  crossing.name="Bike track";
  assert.throws(()=>placeSceneKit(draftWith(crossing),"circle-y",null,center,yaw),
    /sidewalk.*Bike track/i);
  // The point four metres inward is clear of the walk but lies in the circulating lane.
  assert.throws(()=>placeSceneKit(draftWith(wall(inside[0],center[1],inside[2])),
    "circle-y",null,center,yaw), /circulating lane.*Fence/i);
  const outside=wall(blocked[0]+4*dx/length,center[1],blocked[2]+4*dz/length);
  assert.doesNotThrow(()=>placeSceneKit(draftWith(outside),
    "circle-y",null,center,yaw));
});

function checkApproachPaths(layout,arm,profile,label) {
  const world = makeWorld(layout);
  try {
    for (const side of [-1,1]) for (const dz of [-.05,.05]) {
      const probe = offset => {
        const [x,y,z] = profilePoint(arm,profile,[
          side*(profile.width/2+offset),profile.pavement,profile.piece.size[2]/2+dz,
        ]);
        return world.castRayAndGetNormal(new RAPIER.Ray({x,y:y+1,z},{x:0,y:-1,z:0}),2,true);
      };
      // Check both bevels as well as the full-height path across the socket.
      for (const offset of [.05,.2,1.3,2.4,2.55]) {
        const hit = probe(offset);
        const height = offset < .1 || offset > 2.5 ? .075 : .15;
        assert.ok(hit && Math.abs(hit.toi-(1-height))<.001,
          label+" walk at "+[side,dz,offset]+" expected "+height+" got "+(1-hit?.toi));
      }
      for (const offset of [2.65,3.5,4.35]) {
        const hit = probe(offset);
        if (dz < 0) {
          assert.equal(hit,null,"bike track must end outside the roundabout");
        } else {
          assert.equal(hit?.collider.parent().userData.name,"Bike track");
          close(hit.toi,1);
          assert.ok(hit.normal.y > .99);
        }
      }
    }
  } finally {
    world.free();
  }
}

test("new streets respect a saved shop's low frontage while leaving overhead trim clear",()=>{
  for(const yaw of [0,37,180]){
    const a=yaw*Math.PI/180;
    function preview(gap,lift){
      // Put the shop across the non-parking side, with its front toward the track.
      const x=-(localEdge+4.4+gap+10);
      const o=shop("infill-shop",x*Math.cos(a),-x*Math.sin(a),1,17,3);
      o.yaw=90+yaw; o.position[1]=lift;
      const saved=parseLayoutText(layoutJSON(draftWith(o)));
      const before=structuredClone(saved);
      try { return placeSceneKit(saved,localKit,null,[0,0,0],yaw); }
      finally { assert.deepEqual(saved,before); }
    }
    assert.throws(()=>preview(.08,0),/bike track/i);
    assert.doesNotThrow(()=>preview(.60,0));
    assert.throws(()=>preview(.60,-.4),/bike track/i);
    assert.doesNotThrow(()=>preview(2,-.4));
  }
});

test("headroom follows the raised walking surface and drops through the entrance",()=>{
  for(const yaw of [0,37]){
    const a=yaw*Math.PI/180;
    function preview(z,underside,x=localEdge+1.3,width=.04,rise=0) {
      const o=colliderBox("shop-overhang","city-building",
        [x*Math.cos(a)+z*Math.sin(a),underside,-x*Math.sin(a)+z*Math.cos(a)],
        [width,.2,.04],"#eeeeee",yaw);
      if(rise)o.parts[0].rise=rise/o.size[1];
      const saved=parseLayoutText(layoutJSON(draftWith(o)));
      const before=structuredClone(saved);
      try {return placeSceneKit(saved,localKit,null,[0,0,0],yaw);}
      finally {assert.deepEqual(saved,before);}
    }
    assert.throws(()=>preview(12,3.08),/sidewalk.*overhang/i);
    assert.doesNotThrow(()=>preview(12,3.16));
    assert.doesNotThrow(()=>preview(0,3.08));
    // Same projected strip and range of heights. Only the low end of
    // the reversed canopy is over the raised portion of the walk.
    assert.doesNotThrow(()=>preview(12,3.17,localEdge-.2,.8,.20));
    assert.throws(()=>preview(12,3.17,localEdge-.2,.8,-.20),/sidewalk.*overhang/i);
    assert.doesNotThrow(()=>preview(12,3.08,localEdge+.027));
    assert.throws(()=>preview(12,3.08,localEdge+.073),/sidewalk.*overhang/i);
  }
});

test("a saved overhead mesh can dip over the lowered entrance without blocking either raised frontage",()=>{
  for(const yaw of [0,37,45,90,131]){
    const a=yaw*Math.PI/180;
    function preview(offset,lift,rows=[[-25,3.2],[-6,3.2],[-2.8,3.04],[2.8,3.04],[6,3.2],[25,3.2]]){
      const points=rows.map(([z,y])=>[-.9,.9].map(dx=>{
        const x=localEdge+1.3+dx;
        return [x*Math.cos(a)+(z+offset)*Math.sin(a),y+lift,(z+offset)*Math.cos(a)-x*Math.sin(a)];
      }));
      const mesh=terrainPatch("canopy","Gallery canopy",points,"#707070","terrain-grid","firm");
      const saved=parseLayoutText(layoutJSON(draftWith(mesh)));
      const before=structuredClone(saved);
      try {return placeSceneKit(saved,localKit,null,[0,0,0],yaw);}
      finally {assert.deepEqual(saved,before);}
    }
    assert.doesNotThrow(()=>preview(0,0));
    assert.throws(()=>preview(12,0),/sidewalk.*Gallery canopy/i);
    assert.doesNotThrow(()=>preview(12,.12));
    // Sharing the end of the socket is legal, including after rotation.
    assert.doesNotThrow(()=>preview(0,0,[[18,3.04],[20,3.04]]));
    assert.throws(()=>preview(-.02,0,[[18,3.04],[20,3.04]]),/sidewalk.*Gallery canopy/i);
  }
});

test("Junction Block rejects a saved railing on the Canyon T curb return", async () => {
  const { blockId, emptyJunctionBlock, placements } = await import("./fixtures/junctionBlock.mjs");
  const { kit, cursor } = placements[0];
  // Midpoint of the beveled curb on the east approach. The narrow railing
  // follows the tangent and fits wholly between the pavement and sidewalk top.
  for (const yaw of [0, 37]) {
    const a = yaw * Math.PI / 180;
    const dx = 116.70482 - cursor[0], dz = 577.76576 - cursor[2];
    const rail = colliderBox("curb-rail", "wall",
      [cursor[0] + dx*Math.cos(a) + dz*Math.sin(a), cursor[1],
       cursor[2] - dx*Math.sin(a) + dz*Math.cos(a)],
      [.04, .9, .65], "#aaaaaa", yaw - 117.5);
    const saved = parseLayoutText(layoutJSON({ ...emptyJunctionBlock(), objects: [rail] }));
    const before = layoutJSON(saved);
    const preview = () => placeSceneKit(saved, kit, blockId, cursor, yaw);
    assert.throws(preview, /sidewalk.*curb-rail/i);
    assert.equal(layoutJSON(saved), before);
    saved.objects[0].position[1] += 3.2;
    assert.doesNotThrow(preview);
  }
});

test("Junction Block hands off level pavement across the socket and through the parking entrance", async () => {
  const { junctionBlockLayout } = await import("./fixtures/junctionBlock.mjs");
  const world = makeWorld(parseLayoutText(junctionBlockLayout()));
  const street = "scene-street-access-2-1-";
  const probes = [
    [98, 512.05, "scene-circle-t-1-34"], [102, 512.05, "scene-circle-t-1-34"],
    [98, 511.95, street + "1"], [102, 511.95, street + "1"],
    [105.26, 494, street + "5"], // lowered sidewalk
    [107.46, 494, street + "4"], // bike track
    [110, 494, street + "6"], [112.01, 487.9, street + "6"], // aisle and N1
    [127.56, 494, street + "15"], // service alley
  ];
  try {
    for (const [x, z, id] of probes) {
      const hit = world.castRayAndGetNormal(new RAPIER.Ray({ x, y: 5, z }, { x: 0, y: -1, z: 0 }), 2, true);
      assert.equal(hit?.collider.parent().userData.id, id, "support at " + [x, z]);
      close(5 - hit.toi, 4);
      assert.ok(hit.normal.y > .99);
    }
  } finally {
    world.free();
  }
});

test("Junction Block supports a car-sized turn from the lowered entrance into N1", async () => {
  const {junctionBlockLayout,junctionBlockParkingApproach}=await import("./fixtures/junctionBlock.mjs");
  const layout=parseLayoutText(junctionBlockLayout());
  const bay=layout.objects.find(o=>o.name==="Visitor parking · N1");
  const [bayX,,bayZ]=bay.position;
  const poses=junctionBlockParkingApproach(bay);
  // Synthetic 2.6 m wheelbase, 1.6 m track and 4.4 x 1.8 m body envelope.
  const body=new RAPIER.Cuboid(2.2,.65,.9);
  function screen(doc) {
    const world=makeWorld(doc);
    try {
      for (const [x,z,angle] of poses) {
        const c=Math.cos(angle),s=Math.sin(angle);
        for (const along of [-1.3,1.3]) for (const across of [-.8,.8]) {
          const origin={x:x+along*c+across*s,y:5,z:z-along*s+across*c};
          const hit=world.castRayAndGetNormal(new RAPIER.Ray(origin,{x:0,y:-1,z:0}),2,true);
          assert.ok(hit && hit.normal.y>.99,"missing level support at "+JSON.stringify(origin));
          close(5-hit.toi,4);
        }
        const rotation={x:0,y:Math.sin(angle/2),z:0,w:Math.cos(angle/2)};
        const obstacle=world.intersectionWithShape({x,y:4.8,z},rotation,body);
        if (obstacle) return obstacle.parent().userData.id;
      }
      return null;
    } finally { world.free(); }
  }
  assert.equal(screen(layout),null);
  // A narrow post beside the final pose clears both tire lines but clips the body.
  const post=colliderBox("bay-post","wall",[bayX+.89,4,bayZ-1.8],[.04,.7,.04]);
  assert.equal(screen(parseLayoutText(layoutJSON({...layout,objects:[...layout.objects,post]}))),post.id);
});

test("the saved N1 approach clears a continuous body envelope inbound and in reverse", async () => {
  const {junctionBlockLayout,junctionBlockParkingApproach}=await import("./fixtures/junctionBlock.mjs");
  const {junctionParkingSweep}=await import("./fixtures/junctionParkingSweep.mjs");
  const layout=parseLayoutText(junctionBlockLayout());
  const bay=layout.objects.find(o=>o.name==="Visitor parking · N1");
  const poses=junctionBlockParkingApproach(bay);
  const reverse=[...poses].reverse();
  const clear=makeWorld(layout);
  try {
    assert.equal(junctionParkingSweep(clear,poses),null);
    assert.equal(junctionParkingSweep(clear,reverse),null);
  } finally { clear.free(); }

  // A thin post at the outer front corner halfway between two arc samples.
  const post=colliderBox("turn-post","wall",[112.92644,4,491.64509],[.1,.7,.1]);
  post.parts[0].size=[.1,1,.1];
  const blocked=makeWorld(parseLayoutText(layoutJSON({...layout,objects:[...layout.objects,post]})));
  const body=new RAPIER.Cuboid(2.2,.65,.9);
  const intersects=([x,z,a])=>blocked.intersectionWithShape({x,y:4.8,z},
    {x:0,y:Math.sin(a/2),z:0,w:Math.cos(a/2)},body)?.parent().userData.id;
  try {
    assert.ok(poses.every(p=>intersects(p)===undefined),"post must clear all original samples");
    const a=18.5*Math.PI/72;
    assert.equal(intersects([bay.position[0]-4.5+4.5*Math.sin(a),489.5+4.5*Math.cos(a),a]),post.id);
    for (const path of [poses,reverse]) assert.equal(junctionParkingSweep(blocked,path)?.objectId,post.id);
  } finally { blocked.free(); }
});

test("Junction Block turns from the inbound lane into N1 and backs out facing the return lane", async () => {
  const {junctionBlockLayout,junctionBlockStreetTrip} = await import("./fixtures/junctionBlock.mjs");
  const {junctionParkingSweep} = await import("./fixtures/junctionParkingSweep.mjs");
  const layout = parseLayoutText(junctionBlockLayout());
  const lanes = buildDrivingMap(layout.objects).lanes.filter(l => l.road === "scene-street-access-2-1-1");
  const inbound = lanes.find(l => l.end.z < l.start.z);
  const outbound = lanes.find(l => l.end.z > l.start.z);
  const bay = layout.objects.find(o => o.name === "Visitor parking · N1");
  const trip = junctionBlockStreetTrip(bay,inbound,outbound);
  assert.deepEqual(trip.entry.at(-1),[bay.position[0],bay.position[2],Math.PI/2]);
  assert.deepEqual(trip.entry.at(-1),trip.reverse[0]);
  assert.deepEqual(trip.reverse.at(-1),trip.departure[0]);
  assert.deepEqual(trip.entry[0],[inbound.start.x,inbound.start.z,Math.PI/2]);
  assert.deepEqual(trip.departure.at(-1),[outbound.end.x,outbound.end.z,-Math.PI/2]);
  const world = makeWorld(layout);
  try {
    for (const [leg, poses] of Object.entries(trip)) {
      assert.equal(junctionParkingSweep(world,poses),null,leg+" body clearance");
      for (let i = 1; i < poses.length; i++) {
        const [x,z,a] = poses[i-1], [nextX,nextZ,b] = poses[i];
        const heading = (a+b)/2;
        const dx = nextX-x, dz = nextZ-z;
        assert.ok(Math.hypot(dx,dz) <= .251,leg+" pose spacing");
        assert.ok(Math.abs(dx*Math.sin(heading)+dz*Math.cos(heading)) < .00001,leg+" lateral jump");
        const forward = dx*Math.cos(heading)-dz*Math.sin(heading);
        assert.ok(leg==="reverse" ? forward < 0 : forward > 0,leg+" direction");
      }
      for (const [x,z,a] of poses) {
        for (const along of [-1.3,1.3]) for (const side of [-.8,.8]) {
          const origin = {x:x+along*Math.cos(a)+side*Math.sin(a), y:5, z:z-along*Math.sin(a)+side*Math.cos(a)};
          const hit = world.castRayAndGetNormal(new RAPIER.Ray(origin,{x:0,y:-1,z:0}),2,true);
          assert.ok(hit && hit.normal.y>.99,leg+" wheel support "+JSON.stringify(origin));
          close(5-hit.toi,4);
        }
      }
    }
  } finally { world.free(); }
});
