import assert from "node:assert/strict";
import test from "node:test";
import { districtPlaces } from "../src/navigation/lanes/districtPlaces.ts";
import { liveDrivingMap } from "../src/navigation/lanes/liveDrivingMap.ts";
import { drivingDirections } from "../src/navigation/lanes/drivingDirections.ts";
import { createNativeConsoleNavigation } from "../src/vehicles/cockpit/nativeConsoleNavigation.ts";
import { terrainIndices } from "../src/worldBuilder/document/terrainGrid.ts";
import { footprint, partTransform } from "../src/worldBuilder/document/layoutDocument.ts";
import { mapExport, parseMapText } from "../src/worldBuilder/document/mapDocument.ts";
import { geographicDistrict, geoDefault } from "../src/worldBuilder/generation/geoDistrict.ts";
import { lakeMap } from "../src/worldBuilder/generation/lakeAster.ts";
import { previewWestRidge } from "../src/worldBuilder/generation/westRidge.ts";
import { waterfrontPlaces } from "../src/worldBuilder/generation/waterfrontPlaces.ts";

function savedWorld(scale,relief) {
  const {layout,description} = geographicDistrict({...geoDefault,waterfront:true,scale,relief});
  const doc = parseMapText(mapExport(lakeMap(layout,description)));
  return {authored_layout:doc.authored_layout, map_id:doc.map_id, cell:[1000,1000],
    layout:{kind:"fixed_grid",origin:[0,0]}};
}

test("each saved waterfront layout offers two-way curbside directions for every named place on both GPS displays",()=>{
  for (const scale of [.65,.8,.95]) for (const relief of ["Flat","Hills","Valley"]) {
    const world=savedWorld(scale,relief);
    const map=liveDrivingMap(world,"",0,0), places=districtPlaces(map);
    assert.deepEqual(places.map(p=>p.placeId).sort(),Object.keys(waterfrontPlaces).sort(),scale+" "+relief);
    const depot=places.find(p=>p.placeId==="geo-block-2-landmark");
    const dashboard=createNativeConsoleNavigation();
    for (const place of places) {
      const pose={...depot,yaw:null};
      const outbound=drivingDirections(map,pose,undefined,place);
      assert.ok(outbound,place.name);
      assert.ok(drivingDirections(map,place,undefined,depot),place.name+" return");
      const view=dashboard.sample(world,pose,place,null);
      assert.equal(view.title,place.name);
      assert.deepEqual(view.route,outbound);
      const end=outbound.at(-1);
      assert.ok(Math.hypot(end.x-place.x,end.y-place.y,end.z-place.z)<.01);
    }
  }
});

test("a closed frontage, removed visitor point or moved building never routes drivers to a stale curb",()=>{
  const world=savedWorld(.8,"Hills"), map=liveDrivingMap(world,"",0,0);
  const places=districtPlaces(map), ship=places.find(p=>p.placeId==="waterfront-big-e");
  const library=places.find(p=>p.placeId==="waterfront-library");
  assert.equal(world.authored_layout.objects.find(o=>o.id===ship.roadId).name,"Harbor Drive");
  const closed=liveDrivingMap(world,library.roadId,0,0);
  assert.ok(!districtPlaces(closed).some(p=>p.placeId===library.placeId));
  assert.equal(drivingDirections(closed,ship,undefined,library),null);
  const edited={...world,authored_layout:{...world.authored_layout,
    objects:world.authored_layout.objects.filter(o=>o.id!=="waterfront-big-e-entrance")
      .map(o=>o.id===library.placeId?{...o,position:[o.position[0],80,o.position[2]]}:o)}};
  const revised=liveDrivingMap(edited,"",0,0);
  assert.equal(drivingDirections(revised,library,undefined,ship),null);
  assert.equal(drivingDirections(revised,ship,undefined,library),null);
});

test("the branch library has its own accessible curb after a project round trip", () => {
  const base = savedWorld(.8, "Hills");
  const addition = previewWestRidge(base.authored_layout);
  assert.ok(addition.ok, addition.reason);
  const saved = parseMapText(mapExport(lakeMap(addition.layout)));
  const world = { ...base, authored_layout: saved.authored_layout };
  const map = liveDrivingMap(world, "", 0, 0);
  const places = districtPlaces(map);
  assert.ok(places.some(p => p.placeId === "waterfront-library"), "Central Library stays on the waterfront");
  const branch = places.find(p => p.placeId === "west-ridge-library");
  assert.equal(branch?.category, "Civic");
  const door = world.authored_layout.objects.find(o => o.id === "west-ridge-library-entrance");
  const [x, y, z] = door.position;
  assert.ok(Math.hypot(branch.x - x, branch.z - z) <= 22 && Math.abs(branch.y - y) < .5);
  const ship = places.find(p => p.placeId === "waterfront-big-e");
  for (const [from, to] of [[ship, branch], [branch, ship]]) {
    const route = drivingDirections(map, from, undefined, to);
    assert.ok(route && route.length > 2);
    const consoleView = createNativeConsoleNavigation().sample(world, { ...from, yaw: null }, to, null);
    assert.equal(consoleView.title, to.name);
    assert.deepEqual(consoleView.route, route);
  }
  for (const id of [branch.placeId, door.id]) {
    const edited = { ...world, authored_layout: { ...world.authored_layout,
      objects: world.authored_layout.objects.filter(o => o.id !== id) } };
    const changed = liveDrivingMap(edited, "", 0, 0);
    assert.ok(!districtPlaces(changed).some(p => p.placeId === branch.placeId));
    assert.equal(drivingDirections(changed, ship, undefined, branch), null);
  }
  const moved = { ...world, authored_layout: { ...world.authored_layout,
    objects: world.authored_layout.objects.map(o => o.id === branch.placeId
      ? { ...o, position: [o.position[0] + 40, o.position[1], o.position[2]] } : o) } };
  assert.equal(drivingDirections(liveDrivingMap(moved, "", 0, 0), ship, undefined, branch), null);
  assert.equal(drivingDirections(liveDrivingMap(world, branch.roadId, 0, 0), ship, undefined, branch), null);
});


test("the whole path from the GPS stop to the West Ridge doorstep supports a walking capsule", t => {
  const base = savedWorld(.8, "Hills"), preview = previewWestRidge(base.authored_layout);
  assert.ok(preview.ok, preview.reason);
  const world = parseMapText(mapExport(lakeMap(preview.layout)));
  const objects = world.authored_layout.objects;
  const stop = districtPlaces(liveDrivingMap(world, "", 0, 0)).find(p => p.placeId === "west-ridge-library");
  const door = objects.find(o => o.id === "west-ridge-library-entrance");
  assert.ok(stop && door);
  const [x,, end] = door.position, start = stop.z;
  assert.ok(Math.abs(x - stop.x) < .001 && start > end);
  // hub.rs uses a vertical capsule of radius .29 m with a .52 m half-segment.
  // A rectangular sweep encloses it, including both rounded ends at the doorstep.
  const radius = .29, standingHeight = 2 * (.52 + radius), maxRiser = .15, epsilon = .0001;
  const near = (left, right, north, south) =>
    left <= x + radius && right >= x - radius && north <= start + radius && south >= end - radius;
  const support = [];
  let ceiling = Infinity;
  for (const o of objects.filter(o => o.solid)) {
    if (o.terrain || o.model || o.road) {
      const corners = footprint(o), xs = corners.map(p => p[0]), zs = corners.map(p => p[1]);
      if (!near(Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs))) continue;
      assert.ok(o.terrain, o.name + " occupies the walkway");
      const vertices = o.terrain.points.map(position => partTransform(o, { position, size: [0,0,0] }).position);
      const indices = terrainIndices(o.terrain);
      for (let i = 0; i < indices.length; i += 3) {
        const triangle = indices.slice(i, i+3).map(j => vertices[j]);
        const xs = triangle.map(p => p[0]), zs = triangle.map(p => p[2]);
        if (near(Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)))
          assert.ok(triangle.every(p => p[1] <= stop.y+epsilon), o.name + " rises into the walkway");
      }
      continue;
    }
    for (const part of o.parts.filter(p => p.solid !== false)) {
      const { position: [cx, cy, cz], size: [w, h, d], yaw } = partTransform(o, part);
      const c = Math.abs(Math.cos(yaw)), s = Math.abs(Math.sin(yaw));
      const dx = (c*w + s*d)/2, dz = (s*w + c*d)/2;
      if (!near(cx-dx, cx+dx, cz-dz, cz+dz)) continue;
      // Only level, axis-aligned physical slabs can provide continuous support.
      // For overhead clearance the enclosing box is conservative.
      const rise = Math.abs(part.rise ?? 0) * o.size[1], top = cy + (h+rise)/2;
      if (top < stop.y-epsilon) continue;
      if (top > stop.y+maxRiser+epsilon) {
        ceiling = Math.min(ceiling, cy-(h+rise)/2);
      } else if (cx-dx <= x-radius && cx+dx >= x+radius && part.shape === "box" && rise === 0 && c*s < epsilon) {
        const lo = Math.max(end, cz-dz), hi = Math.min(start, cz+dz);
        if (hi > lo) support.push({ lo, hi, top });
      }
    }
  }
  // Split the entire path exactly at the slab edges; a small unsampled gap
  // or a thin overhead obstacle cannot fall between probe positions.
  const edges = [...new Set([end, start, ...support.flatMap(s => [s.lo, s.hi])])].sort((a,b) => b-a);
  let last = stop.y, riser = 0, highest = stop.y;
  for (let i = 1; i < edges.length; i++) {
    const z = (edges[i-1]+edges[i])/2;
    const floor = Math.max(...support.filter(s => s.lo <= z && z <= s.hi).map(s => s.top));
    assert.ok(Number.isFinite(floor), "Missing support at z=" + z);
    riser = Math.max(riser, Math.abs(floor-last));
    highest = Math.max(highest, floor);
    last = floor;
  }
  assert.ok(riser <= maxRiser+epsilon);
  assert.ok(ceiling-highest >= standingHeight, "The walker's head hits a solid part");
  assert.ok(Math.abs(last - (door.position[1]+door.size[1])) < epsilon, "Walk ends on the doorstep");
  t.diagnostic(`${(start-end).toFixed(2)} m curb-to-entry, ${riser.toFixed(2)} m largest step, ${(ceiling-highest).toFixed(2)} m minimum headroom`);
});
