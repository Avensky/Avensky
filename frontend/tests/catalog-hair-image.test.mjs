import assert from "node:assert/strict";
import test from "node:test";
import { catalogHairImage } from "../src/game/characters/catalogHairImage.ts";

const job = {
  hairstylePreview: true,
  look: { character: { id: "mara-vega" }, appearance: { hair: "hair-02" } },
};

test("a published hairstyle reopens from disk and a changed model or framing replaces its image", async t => {
  const saved = new Map();
  const cache = {
    match: async key => saved.get(key)?.clone(),
    put: async (key, response) => saved.set(key, response),
    keys: async () => [...saved.keys()],
    delete: async key => saved.delete(key),
  };
  t.after(() => { delete globalThis.caches; });
  globalThis.caches = { open: async () => cache };
  let rendered = 0;
  const render = async () => new Blob([String(++rendered)], { type: "image/webp" });
  const read = async (revision, release) => (await catalogHairImage(job, revision, release, render)).text();
  assert.equal(await read("bust", "release-a"), "1");
  assert.equal(await read("bust", "release-a"), "1");
  assert.equal(await read("bust", "release-b"), "2");
  assert.equal(await read("three-quarter", "release-b"), "3");
  assert.equal(saved.size, 1);
  assert.equal(await read("dev", undefined), "4");
  await catalogHairImage({ ...job, hairstylePreview: false }, "actor", "release-b", render);
  assert.equal(await read("three-quarter", "release-b"), "3");
  globalThis.caches.open = async () => { throw Error("storage blocked"); };
  assert.equal(await read("bust", "release-b"), "6");
});

test("Mia's old color portrait is replaced even on the same release", async t => {
  const jobMia = { ...job, look: { ...job.look, appearance: { hair: "Mia_01" } } };
  const old = encodeURIComponent(JSON.stringify(["top05-three-quarter-v3", "test-release", "portrait"]));
  let stored = new Response("original-color", { headers: { "X-Avensky-Preview": old, "Content-Type": "image/webp" } });
  globalThis.caches = { open: async () => ({
    match: async () => stored.clone(),
    put: async (_, response) => { stored = response; },
    keys: async () => [],
  }) };
  t.after(() => { delete globalThis.caches; });
  const render = async () => new Blob(["angled"], { type: "image/webp" });
  const blob = await catalogHairImage(jobMia, "portrait", "test-release", render);
  assert.equal(await blob.text(), "angled");
  const cached = await catalogHairImage(jobMia, "portrait", "test-release", () => assert.fail("angled portrait should be cached"));
  assert.equal(await cached.text(), "angled");
});

test("Classic Braid replaces an old bonnet-free portrait without changing the private asset release", async t => {
  const classic = { ...job, look: { ...job.look, appearance: { hair: "Village_Braid_01" } } };
  const old = encodeURIComponent(JSON.stringify(["porcelain-chestnut-three-quarter-v1", "same-release", "classic"]));
  let stored = new Response("bare-crown", { headers: { "X-Avensky-Preview": old, "Content-Type": "image/webp" } });
  globalThis.caches = { open: async () => ({
    match: async () => stored.clone(),
    put: async (_, response) => { stored = response; },
    keys: async () => [],
  }) };
  t.after(() => { delete globalThis.caches; });
  const image = await catalogHairImage(classic, "classic", "same-release", async () =>
    new Blob(["braid-and-bonnet"], { type: "image/webp" }));
  assert.equal(await image.text(), "braid-and-bonnet");
  const cached = await catalogHairImage(classic, "classic", "same-release", () => assert.fail("reuse the bonnet portrait"));
  assert.equal(await cached.text(), "braid-and-bonnet");
});

test("runtime bow and loose-length fits replace only their four cached portraits on the same release", async t => {
  const fitted = ["Jasmine_01", "Elara_01", "Mia_01", "Sophie_01"];
  const unchanged = ["Amber_01", "Village_Braid_01", "Curly_01"];
  const saved = new Map();
  for (const hair of [...fitted, ...unchanged]) {
    const recipe = "porcelain-chestnut-three-quarter-v1" + (hair === "Village_Braid_01" ? "-bonnet-profile-v1"
      : hair === "Curly_01" ? "-mane-front-coils-v3" : "");
    saved.set(`/__wardrobe-thumbnails/mara-vega/${hair}`, new Response("old-" + hair, { headers: {
      "X-Avensky-Preview": encodeURIComponent(JSON.stringify([recipe, "same-release", hair])),
      "Content-Type": "image/webp",
    } }));
  }
  globalThis.caches = { open: async () => ({
    match: async key => saved.get(key)?.clone(),
    put: async (key, response) => { saved.set(key, response); },
    keys: async () => [],
  }) };
  t.after(() => { delete globalThis.caches; });
  for (const hair of [...fitted, ...unchanged]) {
    const current = { ...job, look: { ...job.look, appearance: { hair } } };
    let renders = 0;
    const image = await catalogHairImage(current, hair, "same-release", async () => {
      renders++;
      return new Blob(["fitted-" + hair], { type: "image/webp" });
    });
    assert.equal(renders, fitted.includes(hair) ? 1 : 0, hair);
    const expected = (fitted.includes(hair) ? "fitted-" : "old-") + hair;
    assert.equal(await image.text(), expected);
    const cached = await catalogHairImage(current, hair, "same-release", () => assert.fail("reuse the current portrait: " + hair));
    assert.equal(await cached.text(), expected);
  }
  assert.equal(saved.size, fitted.length + unchanged.length, "revisions replace each existing slot without growing the cache");
});
