import assert from "node:assert/strict";
import test from "node:test";

const pack = "/models/staging-evaluation/world/street-props/exterior-props-library.glb";
const paths = {};
globalThis.__STAGING_ASSET_RELEASE__ = {id:"test", paths};
const { loadPalmSignModels } = await import("../src/world/palmSignModels.ts");
delete globalThis.__STAGING_ASSET_RELEASE__;

test("A missing exterior pack or cancelled drive requests no sign geometry", async t => {
  const fetch = t.mock.method(globalThis, "fetch");
  const life = new AbortController();
  assert.equal(await loadPalmSignModels(life.signal), undefined);
  paths[pack] = true;
  t.after(() => { delete paths[pack]; });
  life.abort();
  assert.equal(await loadPalmSignModels(life.signal), undefined);
  assert.equal(fetch.mock.callCount(), 0);
});

test("Only the registered sign slices are read and a changed export cannot be decoded", async t => {
  paths[pack] = true;
  t.after(() => { delete paths[pack]; });
  const life = new AbortController();
  const fetch = t.mock.method(globalThis, "fetch", async (_url, {headers}) => {
    const range = headers.Range.slice(6);
    const [start, end] = range.split("-").map(Number);
    return new Response(new Uint8Array(end - start + 1), {
      status:206, headers:{"Content-Range":`bytes ${range}/50388424`},
    });
  });
  await assert.rejects(loadPalmSignModels(life.signal), /revision mismatch/);
  assert.deepEqual(fetch.mock.calls.map(call => call.arguments), [
    ["/__staging-assets/test" + pack, {signal:life.signal, headers:{Range:"bytes=32321096-32334235"}}],
    ["/__staging-assets/test" + pack, {signal:life.signal, headers:{Range:"bytes=31590368-31603111"}}],
  ]);
});

test("A gateway ignoring range requests is cancelled before reading the full library", async t => {
  paths[pack] = true;
  t.after(() => { delete paths[pack]; });
  let cancelled = 0;
  t.mock.method(globalThis, "fetch", async () =>
    new Response(new ReadableStream({cancel() { cancelled++; }})));
  await assert.rejects(loadPalmSignModels(new AbortController().signal), /range unavailable/);
  assert.equal(cancelled, 2);
});
