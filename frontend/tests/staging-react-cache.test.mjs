import assert from "node:assert/strict";
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { cacheStagingReact } from "../scripts/staging-react-cache.mts";

function fixture(t) {
  const root = mkdtempSync(join(tmpdir(), "staging-react-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const dir = join(root, "cache");
  const id = join(root, "src", "Menu.tsx");
  mkdirSync(join(root, "scripts"));
  for (const file of ["package-lock.json", "vite.config.ts", "scripts/staging-react-cache.mts"]) {
    writeFileSync(join(root, file), "original");
  }
  const compile = t.mock.fn(async (code, file) => {
    if (code === "invalid") throw new Error("compile failed");
    return { code: "compiled " + code, map: { version: 3, sources: [file] } };
  });
  function start() {
    const plugin = { name: "vite:react-babel", transform: { handler: compile, filter: {} } };
    cacheStagingReact([plugin], root, dir);
    return plugin.transform.handler;
  }
  return { root, dir, id, compile, start };
}

test("identical React inputs reuse code and maps, source and compiler changes invalidate them", async t => {
  const { root, dir, id, compile, start } = fixture(t);
  const expected = await start()("initial", id);
  assert.deepEqual(await start()("initial", id), expected);
  assert.equal(compile.mock.callCount(), 1);
  assert.equal((await start()("edit", id)).code, "compiled edit");
  for (const input of ["package-lock.json", "vite.config.ts", "scripts/staging-react-cache.mts"]) {
    writeFileSync(join(root, input), "changed");
    await start()("edit", id);
  }
  assert.equal(compile.mock.callCount(), 5);
  assert.equal(readdirSync(dir).length, 1);
  await assert.rejects(start()("invalid", id), /compile failed/);
});

test("damaged records recompile and cannot substitute a different module", async t => {
  const { dir, id, compile, start } = fixture(t);
  const run = start();
  const expected = await run("hello", id);
  const file = join(dir, readdirSync(dir)[0]);
  const bad = JSON.parse(readFileSync(file, "utf8"));
  bad.result.code = "wrong";
  for (const content of [JSON.stringify(bad), "truncated"]) {
    writeFileSync(file, content);
    assert.deepEqual(await run("hello", id), expected);
  }
  const other = id.replace("Menu", "Garage");
  await run("hello", other);
  const target = readdirSync(dir).map(name => join(dir, name)).find(name => name !== file);
  writeFileSync(target, readFileSync(file));
  assert.deepEqual((await run("hello", other)).map.sources, [other]);
  assert.equal(compile.mock.callCount(), 5);
});

test("query variants, SSR and files outside client TypeScript bypass the cache", async t => {
  const { root, dir, id, start } = fixture(t);
  const run = start();
  await run("x", id, { ssr: true });
  await run("x", id + "?raw");
  await run("x", join(root, "src", "data.json"));
  await run("x", join(root, "scripts", "build.ts"));
  assert.deepEqual(readdirSync(dir), []);
});
