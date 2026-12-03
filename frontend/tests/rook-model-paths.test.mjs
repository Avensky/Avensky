import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { pathToFileURL } from "node:url";

import { rookActorUrls, rookDorianModelUrl } from "../scripts/character-model-paths.mts";

const stockBase = "/models/characters/villagers/villager-male/villager-male";
const garage = stockBase + ".garage.glb";
const portrait = stockBase + ".portrait.glb";

test("Rook keeps installed stock tiers while the replacement is missing or only an LFS pointer", async t => {
  const directory = await mkdtemp(join(tmpdir(), "avensky-rook-models-"));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const root = pathToFileURL(directory + "/");
  const install = async (url, contents) => {
    const file = new URL(url.slice(1), root);
    await mkdir(new URL(".", file), { recursive: true });
    await writeFile(file, contents);
  };
  assert.deepEqual(rookActorUrls(null, root), { model: null, portrait: null, dorian: false, fallbacks: {} });
  await install(garage, Buffer.alloc(512));
  await install(rookDorianModelUrl, "version https://git-lfs.github.com/spec/v1\n");
  assert.deepEqual(rookActorUrls(null, root), { model: garage, portrait: garage, dorian: false, fallbacks: {} });
  await install(portrait, Buffer.alloc(512));
  assert.deepEqual(rookActorUrls(null, root), { model: garage, portrait, dorian: false, fallbacks: {} });
});

test("Rook activation follows release availability and retains the stock actor as a load fallback", () => {
  const root = new URL("file:///release/public/");
  const released = new Set([garage, portrait]);
  const hasModel = url => released.has("/" + url.href.slice(root.href.length));
  assert.deepEqual(rookActorUrls(null, root, hasModel), {
    model: garage, portrait, dorian: false, fallbacks: {},
  });
  released.add(rookDorianModelUrl);
  assert.deepEqual(rookActorUrls(null, root, hasModel), {
    model: rookDorianModelUrl, portrait: rookDorianModelUrl, dorian: true,
    fallbacks: { [rookDorianModelUrl]: garage },
  });
  released.delete(garage);
  assert.equal(rookActorUrls(null, root, hasModel).fallbacks[rookDorianModelUrl], portrait);
});
