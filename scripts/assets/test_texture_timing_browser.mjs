// Standalone browser contract test. Serves the public museum terrain image and generated controls on loopback.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { once } from "node:events";
import { pathToFileURL } from "node:url";
import test from "node:test";
import { textureTimingReceipt } from "./texture_timing_receipt.mjs";

test("Chromium records separate cold transfer and warm cache receipts", async t => {
  const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ?
    pathToFileURL(process.env.PLAYWRIGHT_MODULE).href : "playwright");
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="2" height="2"><path d="M0 0h2v2H0z"/></svg>';
  const terrain = await readFile(new URL("../../frontend/src/assets/worlds/mini-san-diego-satellite.webp", import.meta.url));
  const digest = createHash("sha256").update(terrain).digest("hex");
  const otherTerrain = Buffer.from(terrain);
  otherTerrain[otherTerrain.length - 1] ^= 1;
  const otherDigest = createHash("sha256").update(otherTerrain).digest("hex");
  const controlDigest = createHash("sha256").update(svg).digest("hex");
  let uncachedRequests = 0, textureRequests = 0, missingRequests = 0, revalidations = 0;
  const server = createServer((req, res) => {
    if (req.url === "/museum.webp") {
      textureRequests++;
      res.writeHead(200, { "Content-Type": "image/webp", "Cache-Control": "public, max-age=3600" }).end(terrain);
    } else if (req.url === "/uncached.webp") {
      uncachedRequests++;
      res.writeHead(200, { "Content-Type": "image/webp", "Cache-Control": "no-store" }).end(terrain);
    } else if (req.url === "/same-size.webp") {
      res.writeHead(200, { "Content-Type": "image/webp", "Cache-Control": "public, max-age=3600" }).end(terrain);
    } else if (req.url === "/revalidate.svg") {
      const headers = { "Content-Type": "image/svg+xml", "Cache-Control": "no-cache", ETag: '"small-texture"' };
      if (req.headers["if-none-match"] === headers.ETag) {
        revalidations++;
        res.writeHead(304, headers).end();
      } else {
        res.writeHead(200, headers).end(svg);
      }
    } else if (req.url === "/missing.svg") {
      missingRequests++;
      res.writeHead(404, { "Content-Type": "text/plain", "Cache-Control": "public, max-age=3600" }).end("missing texture");
    } else if (req.url === "/") {
      res.writeHead(200, { "Content-Type": "text/html", "Cache-Control": "no-store" }).end('<img src="/museum.webp"><img src="/revalidate.svg">');
    } else res.writeHead(404).end();
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => new Promise(resolve => server.close(resolve)));
  const url = "http://127.0.0.1:" + server.address().port;
  const browser = await chromium.launch({ executablePath: process.env.CHROME_BIN });
  try {
    const context = await browser.newContext({ serviceWorkers: "block" });
    async function capture() {
      const page = await context.newPage();
      await page.goto(url);
      await page.locator("img").evaluateAll(images => Promise.all(images.map(img => img.decode())));
      await page.addScriptTag({ content: "window.readReceipt = " + textureTimingReceipt.toString() });
      // An error body also has a nonzero size and can be cached across navigations.
      const missing = await page.evaluate(async () => {
        const response = await fetch("/missing.svg");
        await response.arrayBuffer();
        return response.status;
      });
      assert.equal(missing, 404);
      await page.waitForFunction(() => performance.getEntriesByName(new URL("/missing.svg", location.href).href).length === 1);
      const missingTiming = await page.evaluate(() => {
        const [entry] = performance.getEntriesByName(new URL("/missing.svg", location.href).href);
        return [entry.responseStatus, entry.encodedBodySize, entry.transferSize];
      });
      await assert.rejects(page.evaluate(sha => window.readReceipt("/missing.svg", sha), digest), /HTTP 404/);
      await page.evaluate(async () => (await fetch("/uncached.webp")).arrayBuffer());
      await page.waitForFunction(() => performance.getEntriesByName(new URL("/uncached.webp", location.href).href).length === 1);
      await assert.rejects(page.evaluate(sha => window.readReceipt("/uncached.webp", sha, { verifyCachedBody: true }), digest), /HTTP cache/);
      await page.evaluate(async () => (await fetch("/same-size.webp")).arrayBuffer());
      await page.waitForFunction(() => performance.getEntriesByName(new URL("/same-size.webp", location.href).href).length === 1);
      await assert.rejects(page.evaluate(sha => window.readReceipt("/same-size.webp", sha, { verifyCachedBody: true }), otherDigest), /digest differs/);
      const receipt = await page.evaluate(([terrainDigest, svgDigest]) => Promise.all([
        window.readReceipt("/museum.webp", terrainDigest, { verifyCachedBody: true }), window.readReceipt("/revalidate.svg", svgDigest),
      ]), [digest, controlDigest]);
      await page.close();
      return { receipt, missingTiming };
    }
    const { receipt: [cold], missingTiming: coldError } = await capture();
    const { receipt: [warm, validated], missingTiming: warmError } = await capture();
    const errorBytes = Buffer.byteLength("missing texture");
    assert.deepEqual(coldError, [404, errorBytes, errorBytes + 300]);
    assert.deepEqual(warmError, [404, errorBytes, 0]);
    assert.equal(missingRequests, 1);
    assert.equal(revalidations, 1);
    assert.equal(validated.encodedBodySize, Buffer.byteLength(svg));
    assert.equal(validated.transferSize, 300);
    assert.equal(textureRequests, 1);
    assert.equal(uncachedRequests, 2, "cache verification must never fetch a missing body from the server");
    assert.equal(cold.cachedBodySha256, digest);
    assert.equal(warm.cachedBodySha256, digest);
    assert.equal(cold.encodedBodySize, terrain.length);
    assert.equal(cold.decodedBodySize, terrain.length);
    assert.equal(warm.decodedBodySize, terrain.length);
    assert.equal(warm.encodedBodySize, cold.encodedBodySize);
    assert.ok(cold.transferSize === cold.encodedBodySize + 300);
    assert.equal(warm.transferSize, 0);
    assert.equal(cold.urlSha256, warm.urlSha256);
    assert.ok(warm.navigationStartMs >= cold.responseEndMs);
    for (const receipt of [cold,warm]) {
      assert.ok(receipt.resourceStartMs >= receipt.navigationStartMs);
      assert.ok(receipt.responseEndMs >= receipt.resourceStartMs);
    }
    t.diagnostic(JSON.stringify({ browser: browser.version(), encodedBytes: cold.encodedBodySize,
      coldTransferBytes: cold.transferSize, warmTransferBytes: warm.transferSize, validatedTransferBytes: validated.transferSize, textureRequests, coldError, warmError }));
  } finally {
    await browser.close();
  }
});
