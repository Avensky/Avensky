import assert from "node:assert/strict";

const same = (a, b) => a.length === b.length && a.every((value, axis) => value === b[axis]);
const reverseReturn = points => points.slice(0, -1).reverse().map(point => ({ ...point, id: "return-" + point.id }));

/** The network review uses the measured native placement. Cars start on the
 * surveyed apron, six metres behind each walking approach, before any spawn. */
export function mallNetworkPlan(layout, review) {
  assert.equal(layout.base, "replace");
  assert.equal(layout.ground, false);
  assert.equal(layout.repeat, false);
  assert.equal(review.map_id, layout.map_id);
  assert(same(review.placement.position, [0, 0, 0]) && review.placement.yaw === 0,
    "Use the measured native mall placement for this network route");
  const malls = layout.objects.filter(object => object.model?.asset === "shopping-mall-galleria");
  assert.equal(malls.length, 1);
  assert.equal(malls[0].model.source_sha256, review.source_sha256);
  assert.equal(malls[0].id, review.object_id);
  const route = id => {
    const found = review.routes.find(value => value.id === id)?.waypoints;
    assert(found?.length > 1, "Missing measured route " + id);
    for (const point of found) assert(point.position.length === 3 && point.position.every(Number.isFinite));
    return found;
  };
  const entry = route("south-entry"), ascent = route("south-ascent"), gallery = route("upper-gallery"), north = route("north-entry");
  assert(same(entry[0].position, [4, 0, 70]) && same(north[0].position, [4, 0, -70]),
    "The native apron parking survey must match the review approaches");
  assert(same(entry.at(-1).position, ascent[0].position));
  assert(same(ascent.at(-1).position, gallery[0].position));
  assert(same(gallery.at(-1).position, gallery[0].position));
  const south = [...entry, ...ascent.slice(1), ...gallery.slice(1), ...reverseReturn(ascent), ...reverseReturn(entry)];
  assert.equal(south.length, 31, "Keep the complete reviewed entry/ascent/gallery/descent/exit itinerary");
  const parkedLayout = structuredClone(layout);
  assert.equal(parkedLayout.spawns.length, 2);
  assert.deepEqual(new Set(parkedLayout.spawns.map(spawn => spawn.team)), new Set(["red", "blue"]));
  parkedLayout.spawns = parkedLayout.spawns.map(spawn => ({ ...spawn,
    position: spawn.team === "red" ? [4, 0, 76] : [4, 0, -76],
  }));
  return { layout: parkedLayout, south, north: [...north, ...reverseReturn(north)] };
}

/** Ordinary intermediate destinations keep the existing walkTo deadline useful.
 * This only divides straight reviewed legs; it never places an actor. */
export function walkingDestinations(waypoints, maximum = 5) {
  assert(waypoints.length > 0 && Number.isFinite(maximum) && maximum > 0);
  const result = [waypoints[0]];
  for (let segment = 1; segment < waypoints.length; segment++) {
    const start = waypoints[segment - 1], end = waypoints[segment];
    const distance = Math.hypot(end.position[0] - start.position[0], end.position[2] - start.position[2]);
    const parts = Math.max(1, Math.ceil(distance / maximum));
    for (let part = 1; part <= parts; part++) result.push(part === parts ? end : {
      ...end, id: "between-" + segment + "-" + part,
      position: end.position.map((value, axis) => start.position[axis] + (value - start.position[axis]) * part / parts),
    });
  }
  return result;
}

/** Walk farther out from the real exit side, past the parked chassis, then
 * align with the entrance. Extents come from the actual replicated car. */
export function apronApproach(car, feet, approach, label) {
  const [qx, qy, qz, qw] = car.rotation;
  const half = car.collider.chassis_half_extents, offset = car.collider.chassis_offset ?? [0, 0, 0];
  const corners = [];
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (const sz of [-1, 1]) {
    const x = offset[0] + sx * half[0], y = offset[1] + sy * half[1], z = offset[2] + sz * half[2];
    const tx = 2 * (qy * z - qz * y), ty = 2 * (qz * x - qx * z), tz = 2 * (qx * y - qy * x);
    corners.push([car.position[0] + x + qw * tx + qy * tz - qz * ty,
      car.position[2] + z + qw * tz + qx * ty - qy * tx]);
  }
  assert(corners.flat().every(Number.isFinite));
  assert(Math.abs(feet[0] - car.position[0]) > .5, "The real car exit must reach a side stance");
  assert(Math.abs(feet[1]) < .2, "The real car exit must be supported by the apron");
  const minX = Math.min(...corners.map(point => point[0])), maxX = Math.max(...corners.map(point => point[0]));
  const minZ = Math.min(...corners.map(point => point[1])), maxZ = Math.max(...corners.map(point => point[1]));
  const z = approach.position[2], sideX = feet[0] > car.position[0] ? maxX + .6 : minX - .6;
  assert(z < minZ - .6 || z > maxZ + .6, "Park behind the walking approach before spawning");
  return [
    { id: label + "-exit-stance", position: [feet[0], 0, feet[2]], level: "ground" },
    { id: label + "-outside-car", position: [sideX, 0, feet[2]], level: "ground" },
    { id: label + "-past-car-nose", position: [sideX, 0, z], level: "ground" },
    approach,
  ];
}
