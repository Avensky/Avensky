import assert from "node:assert/strict";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { createServer } from "vite";

test("boarding follows the rotated physical bow, real occupants and the guest's own actor", async t => {
  const server = await createServer({ root: fileURLToPath(new URL("../", import.meta.url)),
    server: { middlewareMode: true, hmr: false, ws: false }, optimizeDeps: { noDiscovery: true },
    appType: "custom", logLevel: "error" });
  t.after(() => server.close());
  const { nearbyKayakHelm, crewedKayak, tandemKayak } =
    await server.ssrLoadModule("/src/game/social/kayakSeat.ts");
  const { kayakSeatAtWaterline } = await server.ssrLoadModule("/src/vehicles/boatPropulsion.ts");
  const base = { position: [0, 0, 0], rotation: [0, 1, 0, 0], speed: 0, room_id: 4 };
  const [x, y, z] = kayakSeatAtWaterline(tandemKayak, 1);
  const helm = { ...base, id: "helm", vehicle_id: tandemKayak };
  const guest = { ...base, id: "guest", vehicle_id: "brz", position: [100, 0, 0] };
  const actor = { grounded: true, feet: [-x, y, -z - 3.15] };
  assert.equal(nearbyKayakHelm([helm, guest], guest.id), undefined, "guest's parked vehicle is far away");
  assert.equal(nearbyKayakHelm([helm, guest], guest.id, { guest: actor }), "helm");
  assert.equal(nearbyKayakHelm([helm, guest], guest.id, { guest: { ...actor, grounded: false } }), undefined);
  assert.equal(nearbyKayakHelm([helm, guest], guest.id, { guest: actor, helm: actor }), undefined);
  assert.equal(nearbyKayakHelm([{ ...helm, speed: 2 }, guest], guest.id, { guest: actor }), undefined);
  assert.equal(nearbyKayakHelm([{ ...helm, room_id: 5 }, guest], guest.id, { guest: actor }), undefined);
  const aboard = { ...helm, paddle_crew: [guest.id, .3, .7, -.2] };
  assert.equal(nearbyKayakHelm([aboard, guest], guest.id, { guest: actor }), undefined);
  assert.equal(crewedKayak([aboard, guest], guest.id), aboard);
  assert.equal(crewedKayak([aboard, guest], helm.id), undefined);
  assert.equal(crewedKayak([helm, guest], guest.id), undefined);
});
