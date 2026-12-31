import { ASSET_ROUTE, isAssetPath } from "../assets/assetPaths.ts";
import { assetUrl } from "../assets/runtimeAssets.ts";
import { MAX_REGIONAL_PAYLOAD_BYTES } from "./regionalManifest.ts";
import { regionalPayloadCache, type RegionalPayloadCache } from "./regionalPayloadCache.ts";

export type RegionalByteDescriptor = { url: string; sha256: string; size: number };
export type RegionalByteTransportOptions = {
  cache?: RegionalPayloadCache; fetch?: typeof globalThis.fetch; resolveUrl?: (url: string) => string;
  maxConcurrent?: number; maxQueued?: number;
};
export type RegionalByteTransport = ReturnType<typeof createRegionalByteTransport>;
type Owner = {
  signal: AbortSignal; aborted: () => void;
  resolve: (bytes: Uint8Array<ArrayBuffer>) => void; reject: (error: unknown) => void;
};
type Job = {
  key: string; descriptor: RegionalByteDescriptor; url: string;
  abort: AbortController; owners: Set<Owner>; active: boolean;
};
const aborted = () => new DOMException("Regional resource request cancelled", "AbortError");
const bounded = (value: number | undefined, fallback: number, min: number, max: number) =>
  Number.isFinite(value) ? Math.floor(Math.min(max, Math.max(min, value!))) : fallback;

async function verified(bytes: ArrayBuffer, descriptor: RegionalByteDescriptor, signal: AbortSignal) {
  signal.throwIfAborted();
  if (!(bytes instanceof ArrayBuffer) || bytes.byteLength !== descriptor.size)
    throw Error("The regional resource byte count changed.");
  const digest = await globalThis.crypto.subtle.digest("SHA-256", bytes);
  signal.throwIfAborted();
  const hash = [...new Uint8Array(digest)].map(value => value.toString(16).padStart(2, "0")).join("");
  if (hash !== descriptor.sha256) throw Error("The regional resource SHA-256 changed.");
  return new Uint8Array(bytes);
}

async function readBytes(response: Response, size: number, signal: AbortSignal): Promise<ArrayBuffer> {
  signal.throwIfAborted();
  const fail = (message: string): never => {
    void response.body?.cancel().catch(() => undefined);
    throw Error(message);
  };
  if (response.status !== 200 || response.redirected || response.headers.has("content-range"))
    fail("The regional resource is unavailable.");
  const declared = response.headers.get("content-length"), encoded = response.headers.get("content-encoding");
  if (encoded && encoded !== "identity") fail("The regional resource response is encoded.");
  if (declared !== null && (!/^\d+$/.test(declared) || Number(declared) !== size))
    fail("The regional resource byte count changed.");
  if (!response.body) throw Error("The regional resource response is empty.");
  const reader = response.body.getReader(), bytes = new Uint8Array(size);
  let offset = 0, complete = false;
  const cancel = () => { void reader.cancel().catch(() => undefined); };
  signal.addEventListener("abort", cancel, { once: true });
  try {
    while (true) {
      signal.throwIfAborted();
      const part = await reader.read();
      signal.throwIfAborted();
      if (part.done) break;
      if (offset + part.value.byteLength > size) throw Error("The regional resource exceeds its byte budget.");
      bytes.set(part.value, offset); offset += part.value.byteLength;
    }
    if (offset !== size) throw Error("The regional resource byte count changed.");
    complete = true; return bytes.buffer;
  } finally {
    signal.removeEventListener("abort", cancel);
    if (!complete) cancel();
    reader.releaseLock();
  }
}

/** The one bounded raw-byte pool for both sector records and their GLBs.
 * Semantic verification and model parsing run after a byte job settles; they
 * never hold a fetch slot while waiting for another job in this same pool.
 * Cached bytes are advisory and are length/hash checked on every acquisition.
 * Retry is owned by sector residency, not by this transport. */
export function createRegionalByteTransport(options: RegionalByteTransportOptions = {}) {
  const cache = options.cache ?? regionalPayloadCache;
  const concurrency = bounded(options.maxConcurrent, 2, 1, 4);
  const queueLimit = bounded(options.maxQueued, 16, 0, 64);
  const jobs = new Map<string, Job>(), queue: Job[] = [];
  let active = 0;

  async function prepare(job: Job) {
    const { descriptor, abort: { signal } } = job, key = "v1:" + descriptor.sha256;
    const saved = await cache.read(key, signal).catch(() => undefined);
    signal.throwIfAborted();
    if (saved) {
      try { return await verified(saved, descriptor, signal); }
      catch {
        signal.throwIfAborted();
        await cache.remove(key, signal).catch(() => undefined);
        signal.throwIfAborted();
      }
    }
    const response = await (options.fetch ?? globalThis.fetch)(job.url,
      { signal, credentials: "same-origin", redirect: "error", cache: "no-store" });
    const bytes = await readBytes(response, descriptor.size, signal);
    const result = await verified(bytes, descriptor, signal);
    await cache.write(key, bytes, signal).catch(() => undefined);
    signal.throwIfAborted();
    return result;
  }
  function settle(job: Job, bytes?: Uint8Array<ArrayBuffer>, error?: unknown) {
    if (jobs.get(job.key) === job) jobs.delete(job.key);
    for (const owner of job.owners) {
      owner.signal.removeEventListener("abort", owner.aborted);
      if (owner.signal.aborted) owner.reject(owner.signal.reason ?? aborted());
      else if (bytes) owner.resolve(bytes);
      else owner.reject(error ?? Error("The regional resource could not be loaded."));
    }
    job.owners.clear();
  }
  function pump() {
    while (active < concurrency && queue.length) {
      const job = queue.shift()!;
      if (!job.owners.size || job.abort.signal.aborted) continue;
      job.active = true; active++;
      void prepare(job).then(bytes => settle(job, bytes), error => settle(job, undefined, error))
        .finally(() => { active--; pump(); });
    }
  }

  return {
    load(descriptor: RegionalByteDescriptor, signal: AbortSignal): Promise<Uint8Array<ArrayBuffer>> {
      if (signal.aborted) return Promise.reject(signal.reason ?? aborted());
      if (!descriptor || !/^[a-f0-9]{64}$/.test(descriptor.sha256) || !Number.isSafeInteger(descriptor.size) ||
          descriptor.size <= 0 || descriptor.size > MAX_REGIONAL_PAYLOAD_BYTES || !isAssetPath(descriptor.url))
        return Promise.reject(Error("The regional resource descriptor is invalid."));
      let url: string;
      try { url = (options.resolveUrl ?? assetUrl)(descriptor.url); }
      catch (error) { return Promise.reject(error); }
      const released = url.slice(ASSET_ROUTE.length + 1, -descriptor.url.length);
      if (url !== descriptor.url && !(url.startsWith(ASSET_ROUTE + "/") && url.endsWith(descriptor.url) && /^[a-f0-9]{64}$/.test(released)))
        return Promise.reject(Error("The regional resource URL is outside the installed asset release."));
      const key = JSON.stringify([url, descriptor.sha256, descriptor.size]);
      let job = jobs.get(key);
      if (!job || job.abort.signal.aborted) {
        if (active >= concurrency && queue.length >= queueLimit)
          return Promise.reject(Error("The regional resource request queue is full."));
        job = { key, descriptor: { ...descriptor }, url, abort: new AbortController(), owners: new Set(), active: false };
        jobs.set(key, job); queue.push(job);
      }
      const owned = job;
      const result = new Promise<Uint8Array<ArrayBuffer>>((resolve, reject) => {
        const owner: Owner = { signal, resolve, reject, aborted: () => {
          owned.owners.delete(owner); signal.removeEventListener("abort", owner.aborted);
          reject(signal.reason ?? aborted());
          if (owned.owners.size) return;
          owned.abort.abort();
          if (!owned.active) {
            const index = queue.indexOf(owned); if (index >= 0) queue.splice(index, 1);
            if (jobs.get(key) === owned) jobs.delete(key);
          }
        } };
        owned.owners.add(owner); signal.addEventListener("abort", owner.aborted, { once: true });
      });
      pump(); return result;
    },
    snapshot: () => ({ active, queued: queue.length, owners: [...jobs.values()].reduce((sum, job) => sum + job.owners.size, 0) }),
  };
}

export const regionalByteTransport = createRegionalByteTransport();
