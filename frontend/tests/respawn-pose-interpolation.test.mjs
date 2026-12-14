import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';

const forward = [0, 0, 0, 1];
const reversed = [0, 1, 0, 0];

function pose(z, respawns, { id = 'driver', rotation = forward, defeated = false } = {}) {
  return {
    id, room_id: 7, vehicle_id: 'brz',
    position: [-57.2, 0.43, z], rotation,
    wheels: [{ id: 'front', position: [-57, 0.34, z + 1], rotation }],
    health: { defeated, ...(respawns === undefined ? {} : { stats: { respawns } }) },
  };
}

function deliver(buffer, entity, tick, serverMs, receivedMs = serverMs) {
  buffer.setSnapshot(entity.id, entity, {
    tick, received_at_ms: receivedMs, simulation_time_s: serverMs / 1000,
  });
}

test('vehicle pose history across a server-confirmed respawn', async t => {
  const vite = await createServer({
    configFile: false,
    root: fileURLToPath(new URL('../', import.meta.url)),
    server: { middlewareMode: true, hmr: false, ws: false },
    appType: 'custom', logLevel: 'error', optimizeDeps: { noDiscovery: true, include: [] },
  });
  t.after(() => vite.close());
  const { PhysicsInterpolationBuffer } = await vite.ssrLoadModule('/src/hooks/usePhysicsInterpolator.ts');

  await t.test('the first render uses the new chassis, wheel and orientation while another vehicle stays smooth', () => {
    const buffer = new PhysicsInterpolationBuffer();
    const spawn = pose(-270, 4, { rotation: reversed });
    deliver(buffer, pose(-243, 3, { defeated: true }), 100, 1000);
    deliver(buffer, pose(0, 0, { id: 'other' }), 100, 1000);
    deliver(buffer, spawn, 106, 1100);
    deliver(buffer, pose(10, 0, { id: 'other' }), 106, 1100);
    for (const now of [1100, 1105, 1116, 1149]) {
      const firstFrame = buffer.getInterpolated('driver', 50, now);
      assert.deepEqual(firstFrame.position, spawn.position);
      assert.deepEqual(firstFrame.rotation, spawn.rotation);
      assert.deepEqual(firstFrame.wheels, spawn.wheels);
    }
    assert.deepEqual(buffer.getInterpolated('other', 50, 1105).position, [-57.2, 0.43, 5.5]);
    deliver(buffer, pose(-260, 4, { rotation: reversed }), 112, 1200);
    assert.equal(buffer.getInterpolated('driver', 50, 1200).position[2], -265);
  });

  await t.test('a missed defeat or an omitted counter can precede a confirmed respawn', () => {
    const buffer = new PhysicsInterpolationBuffer();
    deliver(buffer, pose(0, 7), 100, 1000);
    deliver(buffer, pose(2, undefined), 103, 1050);
    deliver(buffer, pose(90, 8), 106, 1100);
    assert.equal(buffer.getInterpolated('driver', 50, 1102).position[2], 90);
  });

  await t.test('a rescue in place preserves pose history', () => {
    const buffer = new PhysicsInterpolationBuffer();
    deliver(buffer, pose(0, 4, { defeated: true }), 100, 1000);
    deliver(buffer, pose(2, 4), 106, 1100);
    assert.equal(buffer.getInterpolated('driver', 50, 1100).position[2], 1);
  });

  await t.test('late packets, duplicate ticks and old server clocks cannot consume a respawn', () => {
    const buffer = new PhysicsInterpolationBuffer();
    deliver(buffer, pose(0, 3), 100, 1000);
    deliver(buffer, pose(10, 3), 106, 1100);
    deliver(buffer, pose(700, 4), 104, 1080, 1110);
    deliver(buffer, pose(800, 4), 106, 1110);
    deliver(buffer, pose(900, 4), 107, 1090, 1120);
    assert.equal(buffer.getInterpolated('driver', 50, 1100).position[2], 5);
    deliver(buffer, pose(99, 4), 112, 1200);
    assert.equal(buffer.getInterpolated('driver', 50, 1200).position[2], 99);
  });

  await t.test('a missing or first-known counter preserves existing interpolation', () => {
    const buffer = new PhysicsInterpolationBuffer();
    const legacy = pose(0, undefined, { defeated: true });
    delete legacy.health;
    deliver(buffer, legacy, 100, 1000);
    deliver(buffer, pose(6, undefined), 106, 1100);
    assert.equal(buffer.getInterpolated('driver', 50, 1100).position[2], 3);
    deliver(buffer, pose(10, 7), 112, 1200);
    assert.equal(buffer.getInterpolated('driver', 50, 1200).position[2], 8);
  });
});
