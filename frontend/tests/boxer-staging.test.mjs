import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

test("only staging loads the optional boxer bank, with local overrides and recoverable failures", async t => {
  const path = "/models/vehicle-audio/brz-recordings.bin";
  const release = { id: "a".repeat(64), paths: {} };
  globalThis.__STAGING_ASSET_RELEASE__ = release;
  globalThis.window = { location: { origin: "https://staging.avensky.com" } };
  t.after(() => {
    delete globalThis.__STAGING_ASSET_RELEASE__;
    delete globalThis.window;
  });
  const { boxerRecording, hasStagedBoxer, stagedBoxerStatus, subscribeStagedBoxer } =
    await import("../src/audio/boxerRecording.ts");
  const changes = [];
  t.after(subscribeStagedBoxer(() => changes.push(stagedBoxerStatus())));
  const { setLocalBoxer } = await import("../src/audio/localBoxer.ts");
  let respond = () => new Response(null, { status: 401 });
  const request = t.mock.method(globalThis, "fetch", async () => respond());

  assert.equal(hasStagedBoxer(), false);
  assert.equal(await boxerRecording(), null);
  release.paths[path] = true;
  window.location.origin = "https://play.avensky.com";
  assert.equal(await boxerRecording(), null);
  window.location.origin = "http://localhost:5173";
  assert.equal(await boxerRecording(), null);
  assert.equal(request.mock.callCount(), 0);

  window.location.origin = "https://staging.avensky.com";
  assert.equal(hasStagedBoxer(), true);
  assert.deepEqual(await Promise.all([boxerRecording(), boxerRecording()]), [null, null]);
  assert.equal(request.mock.callCount(), 1);
  assert.deepEqual(changes, ["loading", "failed"]);
  const [url, options] = request.mock.calls[0].arguments;
  assert.equal(url, "/__staging-assets/" + release.id + path);
  assert.equal(options.credentials, "same-origin");
  assert.equal(options.mode, "same-origin");
  assert.equal(options.redirect, "error");
  respond = () => { throw Error("offline"); };
  assert.equal(await boxerRecording(), null);
  respond = () => new Response("sign-in page");
  assert.equal(await boxerRecording(), null);
  respond = () => new Response(new Uint8Array(253100));
  assert.equal(await boxerRecording(), null, "a wrong hash must fail even at the right size");

  // Keep the private recording out of the repo. Integration runs can supply
  // the real file to exercise verification without stubbing the digest.
  const wav = process.env.BOXER_TEST_WAV ? await readFile(process.env.BOXER_TEST_WAV) : new Uint8Array(253100);
  if (!process.env.BOXER_TEST_WAV) {
    const hash = "a7e3ee4455cc7e8e93dae72266fff30eac8eb1f3b2b63528072270922e176eb4";
    t.mock.method(crypto.subtle, "digest", async () => Uint8Array.from(Buffer.from(hash, "hex")).buffer);
  }
  respond = () => new Response(wav);
  const [first, second] = await Promise.all([boxerRecording(), boxerRecording()]);
  assert.equal(first.byteLength, wav.byteLength);
  assert.deepEqual(changes.slice(-2), ["loading", "ready"]);
  assert.equal(second, first);
  assert.equal(await boxerRecording(), first);
  assert.equal(request.mock.callCount(), 5);
  const local = await setLocalBoxer(new File([wav], "BRZ-Recordings.wav"));
  assert.notEqual(local.bytes, first);
  assert.equal(await boxerRecording(), local.bytes);
  await setLocalBoxer(null);
  assert.equal(await boxerRecording(), first);
  assert.equal(request.mock.callCount(), 5);
});
