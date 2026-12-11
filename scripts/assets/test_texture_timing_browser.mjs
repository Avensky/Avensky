// Standalone browser contract test. Serves only a generated SVG on loopback.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { createServer } from "node:http";
import { once } from "node:events";
import { pathToFileURL } from "node:url";
import test from "node:test";
import { textureTimingReceipt } from "./texture_timing_receipt.mjs";

test("Chromium records separate cold transfer and warm cache receipts", async t => {
  const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ?
    pathToFileURL(process.env.PLAYWRIGHT_MODULE).href : "playwright");
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="2" height="2"><path d="M0 0h2v2H0z"/></svg>';
  const digest = createHash("sha256").update(svg).digest("hex");
  let textureRequests = 0;
  const server = createServer((req, res) => {
    if (req.url === "/texture.svg") {
      textureRequests++;
      res.writeHead(200, { "Content-Type": "image/svg+xml", "Cache-Control": "public, max-age=3600" }).end(svg);
    } else if (req.url === "/") {
      res.writeHead(200, { "Content-Type": "text/html", "Cache-Control": "no-store" }).end('<img src="/texture.svg">');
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
      await page.locator("img").evaluate(img => img.decode());
      await page.addScriptTag({ content: "window.readReceipt = " + textureTimingReceipt.toString() });
      const receipt = await page.evaluate(sha => window.readReceipt("/texture.svg", sha), digest);
      await page.close();
      return receipt;
    }
    const cold = await capture(), warm = await capture();
    assert.equal(textureRequests, 1);
    assert.equal(cold.encodedBodySize, Buffer.byteLength(svg));
    assert.equal(warm.encodedBodySize, cold.encodedBodySize);
    assert.ok(cold.transferSize >= cold.encodedBodySize);
    assert.equal(warm.transferSize, 0);
    assert.equal(cold.urlSha256, warm.urlSha256);
    assert.ok(warm.navigationStartMs >= cold.responseEndMs);
    t.diagnostic(JSON.stringify({ browser: browser.version(), encodedBytes: cold.encodedBodySize,
      coldTransferBytes: cold.transferSize, warmTransferBytes: warm.transferSize, textureRequests }));
  } finally {
    await browser.close();
  }
});
