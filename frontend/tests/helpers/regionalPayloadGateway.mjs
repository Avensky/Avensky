import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { once } from "node:events";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { assetGateway } from "../../../deploy/staging-assets/gateway.mjs";
import { resolveAssetUrl } from "../../src/assets/assetPaths.ts";
import { sealRelease } from "../../scripts/staging-release.mjs";

export function deferred() {
  let resolve;
  const promise = new Promise(done => { resolve = done; });
  return { promise, resolve };
}

/** The real gateway sends the selected checked-in payload bytes over HTTP.
 * Optional private model files stay outside the repository. Storage outcomes
 * are injected at the gateway's existing readObject boundary. */
export async function regionalPayloadGateway(policy = () => {}, options = {}) {
  const document = options.document ?? JSON.parse(await readFile(new URL("../fixtures/regional-remote-contract.json", import.meta.url), "utf8"));
  const resources = await Promise.all(document.regional_manifest.sectors.map(async sector => {
    const descriptor = sector.payload;
    const name = descriptor.url.split("/").at(-1);
    const bytes = await readFile(options.payloadDirectory ? resolve(options.payloadDirectory, name)
      : new URL("../fixtures/regional-payloads/" + name, import.meta.url));
    assert.equal(bytes.length, descriptor.size);
    return { kind: "sector", sector, descriptor, bytes };
  }));
  if (options.modelSourceRoot) for (const dependency of document.regional_manifest.asset_dependencies ?? []) {
    assert(/^\/models\/[A-Za-z0-9_./-]+\.glb$/.test(dependency.url) && !dependency.url.split("/").includes(".."));
    const bytes = await readFile(resolve(options.modelSourceRoot, "." + dependency.url));
    assert.equal(bytes.length, dependency.size, "The private model byte count changed");
    assert.equal(createHash("sha256").update(bytes).digest("hex"), dependency.sha256, "The private model SHA-256 changed");
    resources.push({ kind: "model", dependency, descriptor: dependency, bytes });
  }
  const release = sealRelease({ assets: Object.fromEntries(resources.map(({ descriptor }) =>
    [descriptor.url, { sha256: descriptor.sha256, size: descriptor.size }])) });
  const requests = [];
  const reader = async (key, { signal }) => {
    const resource = resources.find(({ descriptor }) => key === "staging/objects/" + descriptor.sha256);
    if (!resource) return new Response(null, { status: 404 });
    const record = { kind: resource.kind, sectorId: resource.sector?.id ?? null, url: resource.descriptor.url,
      key, bytes: 0, aborted: false, completed: false };
    requests.push(record);
    signal.addEventListener("abort", () => { if (!record.completed) record.aborted = true; }, { once: true });
    const send = (bytes = resource.bytes, wait) => {
      const body = new ReadableStream({
        start(controller) {
          const split = wait ? Math.min(128, bytes.length - 1) : bytes.length;
          controller.enqueue(bytes.subarray(0, split)); record.bytes += split;
          if (!wait) { record.completed = true; controller.close(); return; }
          let cancelled = false;
          const abort = () => { cancelled = true; controller.error(new DOMException("Transfer cancelled", "AbortError")); };
          signal.addEventListener("abort", abort, { once: true });
          void wait.then(() => {
            signal.removeEventListener("abort", abort);
            if (cancelled || signal.aborted) return;
            controller.enqueue(bytes.subarray(split)); record.bytes += bytes.length - split;
            record.completed = true; controller.close();
          });
        },
      });
      return new Response(body, { headers: { "Content-Length": String(bytes.length) } });
    };
    return await policy({ ...resource, signal, record, send, requests }) ?? send();
  };
  const server = assetGateway([release], reader);
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const base = "http://127.0.0.1:" + server.address().port;
  return {
    document, resources, release, requests, base,
    resolveUrl: url => resolveAssetUrl(url, { id: release.id, paths: release.assets }),
    fetch: (url, init) => fetch(new URL(url, base), init),
    async close() {
      server.closeAllConnections();
      await new Promise(resolve => server.close(resolve));
    },
  };
}
