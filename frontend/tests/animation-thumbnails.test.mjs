import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { buildThumbnails, candidatePhases, generateThumbnailAssets } from "../scripts/build-animation-thumbnails.mjs";

test("representative selection does not silently use neutral endpoints for a motion", () => {
  const keys = [[0, {}], [.3, { head: [0, .4, 0] }], [.7, { head: [0, -.4, 0] }], [1, {}]];
  assert.deepEqual(candidatePhases({ keys }), keys.slice(1, -1));
  assert.deepEqual(candidatePhases({ keys }, true), keys);
  assert.deepEqual(candidatePhases({ keys: [[0, {}], [1, {}]] }), [[0, {}], [1, {}]]);
});

test("static art covers every authored standing/held source and stays primitive-only", async () => {
  const { files, ids, manifest } = await generateThumbnailAssets();
  assert.equal(ids.length, 339); // 211 standing + 124 held + three makeup + fallback.
  assert.equal(new Set(ids).size, ids.length);
  for (const id of ["generic", "010", "bag-lift", "walk-casual", "pose-neutral", "pose-hand-on-hip", "redo-lipstick"]) assert.ok(ids.includes(id), id);
  assert.ok(!ids.includes("drive-race-start"), "a context-dependent cockpit must use the explicit generic fallback");
  for (const [filename, svg] of files) {
    assert.match(filename, /^[a-z0-9][a-z0-9_-]*\.[a-f0-9]{12}\.svg$/i);
    assert.match(svg, /viewBox="0 0 120 160"/);
    assert.doesNotMatch(svg, /NaN|Infinity|<image\b|<script\b|<foreignObject\b|https?:\/\/(?!www\.w3\.org\/2000\/svg)/);
    assert.match(svg, /<desc>/);
  }
  const art = id => [...files].find(([name]) => name.startsWith(id + "."))[1];
  assert.match(art("201"), /data-side="right" data-closure="1"/);
  assert.match(art("202"), /data-side="left" data-closure="1"/);
  assert.match(art("203"), /data-side="right" data-closure="1"/);
  assert.match(art("010"), /data-phase="0\.[1-9]/);
  assert.match(art("178"), /data-phase="0\.48"/, "the flag-drop drawing uses the authored drop beat");
  assert.notEqual(art("010").match(/<path d="[^"]+/)[0], art("pose-neutral").match(/<path d="[^"]+/)[0]);
  assert.doesNotMatch(manifest, /\bimport\b|AnimationMixer|jointNames|new /);
});

test("checked-in art is deterministic and up to date", async () => {
  assert.deepEqual(await buildThumbnails({ check: true }), { count: 339, check: true });
});

test("runtime thumbnail stays a decorative lazy image without an actor or renderer", async () => {
  const component = await readFile(new URL("../src/game/characters/MotionThumbnail.tsx", import.meta.url), "utf8");
  assert.match(component, /<img/);
  assert.match(component, /alt=""/);
  assert.match(component, /loading="lazy"/);
  assert.match(component, /decoding="async"/);
  assert.doesNotMatch(component, /from ["'](?:three|@react-three)|<Canvas|useFrame|AnimationMixer|buildEmoteClips/);
});
