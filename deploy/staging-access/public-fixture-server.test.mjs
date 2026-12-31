import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { constants } from "node:fs";
import { access, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

const publicCollision = fileURLToPath(new URL("../../avenlab-server/tests/fixtures/public-mall-colliders.json", import.meta.url));
const fixtureBanner = /AvenLab PUBLIC TEST FIXTURE/;

// These are actual process checks. Missing executables or timeouts must fail,
// rather than accidentally satisfying an expected startup rejection.
function rejectedStartup(binary, env, args = []) {
  return new Promise((accept, reject) => {
    const clean = Object.fromEntries(Object.entries(env).filter(([, value]) => value !== undefined));
    const child = spawn(binary, args, { env: clean, stdio: ["ignore", "pipe", "pipe"] });
    let stdout = "", stderr = "";
    const timer = setTimeout(() => {
      child.kill("SIGKILL");
      reject(Error("Expected startup rejection did not finish before the deadline"));
    }, 8000);
    child.stdout.on("data", bytes => { stdout = (stdout + bytes).slice(-16384); });
    child.stderr.on("data", bytes => { stderr = (stderr + bytes).slice(-16384); });
    child.once("error", error => { clearTimeout(timer); reject(error); });
    child.once("close", (code, signal) => {
      clearTimeout(timer);
      try {
        assert.equal(signal, null, "the guard must exit normally, not be killed");
        assert.equal(typeof code, "number");
        assert.notEqual(code, 0, "a rejected startup must return failure");
        assert.doesNotMatch(stdout, /WebSocket listening on/, "rejection must precede listeners");
        accept({ stdout, stderr });
      } catch (error) { reject(error); }
    });
  });
}

test("public-fixture and production binaries retain distinct startup boundaries", { timeout: 30_000 }, async t => {
  const production = process.env.AVENSKY_TEST_PRODUCTION_BIN;
  const fixture = process.env.AVENSKY_TEST_FIXTURE_BIN;
  assert(production && fixture, "Set both AVENSKY_TEST_PRODUCTION_BIN and AVENSKY_TEST_FIXTURE_BIN to built binaries");
  assert.notEqual(resolve(production), resolve(fixture));
  await Promise.all([access(production, constants.X_OK), access(fixture, constants.X_OK)]);
  const directory = await mkdtemp(join(tmpdir(), "avensky-public-fixture-"));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const staging = join(directory, "staging");
  await mkdir(staging);
  const missing = join(directory, "absent-collision.json");
  const corrupted = join(directory, "corrupt-collision.json");
  const bytes = await readFile(publicCollision);
  bytes[0] ^= 1;
  await writeFile(corrupted, bytes);
  const base = {
    ...process.env,
    AVENLAB_ENV: "staging",
    AVENLAB_BIND: "127.0.0.1:0",
    AVENLAB_PLAYER_ACCOUNTS: "1",
    AVENLAB_SOCIAL_PATH: join(staging, "social.json"),
    AVENLAB_STAGING_SIGN_IN_KEY: "1".repeat(64),
    AVENSKY_MALL_COLLISION_PATH: publicCollision,
  };

  await t.test("fixture refuses public, wildcard and DNS binds before loading state", async () => {
    for (const bind of [undefined, "0.0.0.0:9001", "[::]:9001", "203.0.113.1:9001", "localhost:9001"]) {
      const result = await rejectedStartup(fixture, { ...base, AVENLAB_BIND: bind });
      assert.match(result.stderr, /Public fixture server (requires|refuses).*loopback AVENLAB_BIND/);
      assert.doesNotMatch(result.stdout, fixtureBanner);
    }
  });
  await t.test("fixture keeps the actual staging authentication environment", async () => {
    const result = await rejectedStartup(fixture, { ...base, AVENLAB_ENV: "test" });
    assert.match(result.stderr, /Public fixture server requires AVENLAB_ENV=staging/);
  });
  await t.test("fixture refuses implicit collision paths and CLI dispatch", async () => {
    const absent = await rejectedStartup(fixture, { ...base, AVENSKY_MALL_COLLISION_PATH: undefined });
    assert.match(absent.stderr, /Public fixture server requires an explicit public AVENSKY_MALL_COLLISION_PATH/);
    const bench = await rejectedStartup(fixture, base, ["--capacity-bench"]);
    assert.match(bench.stderr, /Public fixture server does not accept command-line options/);
  });
  await t.test("fixture still requires existing bytes and the exact digest", async () => {
    const absent = await rejectedStartup(fixture, { ...base, AVENSKY_MALL_COLLISION_PATH: missing });
    assert.match(absent.stdout, fixtureBanner);
    assert.match(absent.stderr, /Private mall collision file is unavailable/);
    const corrupt = await rejectedStartup(fixture, { ...base, AVENSKY_MALL_COLLISION_PATH: corrupted });
    assert.match(corrupt.stdout, fixtureBanner);
    assert.match(corrupt.stderr, /Mall collision digest mismatch/);
  });
  await t.test("production cannot select the public fixture through environment or CLI", async () => {
    const result = await rejectedStartup(production, { ...base, AVENSKY_PUBLIC_INTEGRATION_SERVER: "1" }, ["--public-fixture"]);
    assert.doesNotMatch(result.stdout, fixtureBanner);
    assert.match(result.stderr, /Private mall collision file size mismatch|Mall collision digest mismatch/);
  });
  await t.test("production requires an explicitly supplied private collision file", async () => {
    const result = await rejectedStartup(production, { ...base, AVENSKY_MALL_COLLISION_PATH: missing });
    assert.doesNotMatch(result.stdout, fixtureBanner);
    assert.match(result.stderr, /Private mall collision file is unavailable/);
  });
});
