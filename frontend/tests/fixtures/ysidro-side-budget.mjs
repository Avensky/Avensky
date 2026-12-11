// Independent collision sampling of #542's illustrative 24/32 m alignment.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { CubicBezierCurve, Vector2 } from "three";
import RAPIER from "@dimforge/rapier3d-compat";
import { makeWorld } from "./threeCityCollisionWorld.mjs";

export function descentBudget(curve, offset, samples, deckHeight, toeHeight) {
  let previous, distance = 0, lastDeck;
  for (let i = 0; i <= samples; i++) {
    const t = i / samples;
    const tangent = curve.getTangent(t);
    const p = curve.getPoint(t).addScaledVector(new Vector2(-tangent.y, tangent.x), offset);
    if (previous) distance += p.distanceTo(previous);
    const y = deckHeight(p);
    if (i === 0) assert.ok(Number.isFinite(y), "unsupported departure");
    if (Number.isFinite(y)) lastDeck = { distance, y };
    previous = p;
  }
  const toeY = toeHeight(previous);
  assert.ok(Number.isFinite(toeY), "unsupported port toe");
  const availableM = distance - lastDeck.distance;
  assert.ok(availableM > 0, "no deck exit");
  const dropM = lastDeck.y - toeY;
  assert.ok(dropM >= 0, "expected a descent");
  return { offset, dropM, availableM, marginM: availableM - dropM / 0.115 };
}

if (import.meta.main) {
  const [checkout, file] = process.argv.slice(2);
  const route = JSON.parse(readFileSync(file, "utf8"));
  assert.equal(route.revision, "746b99e07df095840efd5a4aa58920160a372abc");
  assert.equal(createHash("sha256").update(JSON.stringify(route.waypoints)).digest("hex"),
    "15ff1f8d875e0ae5709c8b74a668de0fe245e4d5bc2fc6602447e2cc1018dd98");
  const path = "avenlab-server/src/assets/blocks/binational_practice_colliders.json";
  const git = (...args) => execFileSync("git", ["-C", checkout, ...args], { maxBuffer: 4 * 1024 * 1024 });
  assert.equal(git("rev-parse", route.revision + ":" + path).toString().trim(), route.mapBlob);
  const objects = JSON.parse(git("cat-file", "blob", route.mapBlob)).authored_layout.objects;
  const point = i => new Vector2(route.waypoints[i][0], route.waypoints[i][2]);
  const start = point(19), end = point(47);
  const curve = new CubicBezierCurve(start, start.clone().addScaledVector(start.clone().sub(point(18)).normalize(), 24),
    end.clone().addScaledVector(point(48).sub(end).normalize(), -32), end);
  await RAPIER.init();
  const deck = makeWorld({ objects: objects.filter(o => /^bi-internacional-deck-[01]$/.test(o.id)) });
  const port = makeWorld({ objects: objects.filter(o => o.id === "bi-ysidro-port-0") });
  const surface = world => p => {
    const hit = world.castRay(new RAPIER.Ray({ x: p.x, y: 40, z: p.y }, { x: 0, y: -1, z: 0 }), 60, true);
    return hit ? 40 - hit.toi : null;
  };
  try {
    const measure = samples => [-1.8, 0, 1.8].map(offset => descentBudget(curve, offset, samples, surface(deck), surface(port)));
    const coarse = measure(4096), tracks = measure(8192);
    assert.ok(tracks.every((v,i) => Math.abs(v.marginM - coarse[i].marginM) < 0.03), "unstable edge budget");
    console.log(JSON.stringify({ designRevision: "4c413ee64f6d279996d5a71615c3a32e65ed8f01",
      target: route.revision, mapBlob: route.mapBlob, tracks }, null, 2));
    if (tracks.some(v => v.marginM < 0)) process.exitCode = 1;
  } finally {
    deck.free();
    port.free();
  }
}
