// Run in the page that loaded the texture. The caller supplies the digest of
// the approved build artifact. The optional body check reads only the local HTTP cache.
export async function textureTimingReceipt(resourceUrl, contentSha256, { verifyCachedBody = false } = {}) {
  const url = new URL(resourceUrl, location.href);
  if (url.origin !== location.origin || !/^https?:$/.test(url.protocol))
    throw Error("Select a same-origin HTTP texture");
  if (!/^[a-f0-9]{64}$/.test(contentSha256)) throw Error("Expected the artifact SHA-256");
  const entries = performance.getEntriesByName(url.href, "resource");
  if (entries.length !== 1) throw Error("Expected one texture request in this navigation");
  const [entry] = entries;
  if (entry.responseStatus !== 200)
    throw Error("Expected a complete HTTP 200 texture response, observed HTTP " + (entry.responseStatus ?? "unknown"));
  if (entry.workerStart !== 0 || !entry.encodedBodySize || !entry.responseEnd)
    throw Error("Expected a completed direct texture request with readable timing");
  if (!Number.isFinite(entry.startTime) || entry.startTime < 0 || entry.startTime > entry.responseEnd)
    throw Error("Expected texture resource start before response completion");
  const digest = async bytes => Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)),
    n => n.toString(16).padStart(2, "0")).join("");
  let cachedBodySha256;
  if (verifyCachedBody) {
    if (navigator.serviceWorker?.controller) throw Error("Use a page without a controlling service worker");
    const response = await fetch(url, { cache: "only-if-cached", mode: "same-origin", redirect: "error" })
      .catch(cause => { throw new Error("Texture unavailable in the HTTP cache", { cause }); });
    if (response.status !== 200) throw Error("Complete texture body unavailable in the HTTP cache");
    const body = await response.arrayBuffer();
    if (body.byteLength !== entry.decodedBodySize) throw Error("Cached texture size differs from timing");
    cachedBodySha256 = await digest(body);
    if (cachedBodySha256 !== contentSha256) throw Error("Cached texture digest differs from the build artifact");
  }
  return {
    responseStatus: entry.responseStatus, sameOrigin: true, workerStart: entry.workerStart,
    urlSha256: await digest(new TextEncoder().encode(url.href)),
    ...(verifyCachedBody && { cachedBodySha256 }),
    sha256: contentSha256, navigationStartMs: performance.timeOrigin,
    resourceStartMs: performance.timeOrigin + entry.startTime,
    responseEndMs: performance.timeOrigin + entry.responseEnd,
    encodedBodySize: entry.encodedBodySize, decodedBodySize: entry.decodedBodySize, transferSize: entry.transferSize,
  };
}
