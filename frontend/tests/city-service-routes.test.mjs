import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { atServiceStop, cityServiceRoutes, nextServiceDestination, selectedServiceStop, serviceDestination } from '../src/navigation/lanes/cityServiceRoutes.ts';
import { drivingDirections } from '../src/navigation/lanes/drivingDirections.ts';
import { liveDrivingMap } from '../src/navigation/lanes/liveDrivingMap.ts';

const world = JSON.parse(readFileSync(new URL('../../avenlab-server/src/assets/blocks/american_three_cities_colliders.json', import.meta.url)));
const map = liveDrivingMap(world, '', 0, 0);
const services = cityServiceRoutes(map);

test('both deployed teams can drive to the four Eastbank service routes', () => {
  assert.deepEqual(services.filter(r => r.id.startsWith('eastbank-')).map(r => r.id), ['eastbank-deliveries', 'eastbank-fuel', 'eastbank-freight', 'eastbank-bus']);
  for (const route of services) {
    const start = serviceDestination(route, 0);
    assert.deepEqual(route.points[0], route.stops[0].position.point);
    assert.deepEqual(route.points.at(-1), route.stops.at(-1).position.point);
    for (const spawn of world.authored_layout.spawns) {
      const [x,y,z] = spawn.position;
      const directions = drivingDirections(map, {x,y,z}, spawn.yaw * Math.PI / 180, start);
      assert.ok(directions?.length > 1, spawn.id + ' to ' + route.name);
      assert.deepEqual(directions.at(-1), route.points[0]);
    }
  }
});

test('the cockpit and HUD can reproduce the planned wide turns on both loaded hauls', () => {
  for (const route of services.filter(route => route.articulated)) {
    const pickup = route.stops[0].position;
    const lane = map.lanes[pickup.lane];
    const yaw = Math.atan2(lane.end.x - lane.start.x, lane.end.z - lane.start.z);
    const guided = drivingDirections(map, pickup.point, yaw, serviceDestination(route, 1));
    assert.deepEqual(guided, route.points, route.name);
  }
});

test('bus service follows three eastbound stops and requires a curbside stop on the correct deck', () => {
  const bus = services.find(r => r.id === 'eastbank-bus');
  assert.deepEqual(bus.minutes, [0,2,4]);
  for (const [i, stop] of bus.stops.entries()) {
    const dest = serviceDestination(bus, i);
    const lane = map.lanes[stop.position.lane];
    assert.ok(lane.road.startsWith('drivable-city-3-avenue-3-'));
    assert.ok(lane.end.x > lane.start.x && Math.abs(dest.z - 32.5) < .02);
    assert.equal(selectedServiceStop(map, dest)?.stop, stop);
    assert.equal(atServiceStop(dest, [dest.x, dest.y + 1, dest.z], 0), true);
    assert.equal(atServiceStop(dest, [dest.x, dest.y + 1, dest.z - 5], 0), false);
    assert.equal(atServiceStop(dest, [dest.x, dest.y - 5, dest.z], 0), false);
    assert.equal(atServiceStop(dest, [dest.x, dest.y, dest.z], 4), false);
  }
});

test('scheduled stops advance in order and completing the terminal ends GPS directions', () => {
  const bus = services.find(r => r.id === 'eastbank-bus');
  let destination = serviceDestination(bus, 0);
  for (const i of [1, 2]) {
    destination = nextServiceDestination(map, destination);
    assert.deepEqual(destination, serviceDestination(bus, i));
  }
  destination = nextServiceDestination(map, destination);
  assert.equal(destination.serviceComplete, true);
  assert.equal(nextServiceDestination(map, destination), undefined);
  assert.equal(drivingDirections(map, bus.stops[0].position.point, undefined, destination), null);
});

test('missing asphalt withdraws a route and invalidates its old destination', () => {
  const bus = services.find(r => r.id === 'eastbank-bus');
  const first = bus.stops[0].position;
  const closed = liveDrivingMap(world, map.lanes[first.lane].road, 0, 0);
  assert.equal(cityServiceRoutes(closed).some(r => r.id === bus.id), false);
  assert.equal(drivingDirections(closed, first.point, undefined, serviceDestination(bus, 0)), null);
  assert.equal(drivingDirections(map, first.point, undefined, {...serviceDestination(bus, 0), x: 50}), null);
});
