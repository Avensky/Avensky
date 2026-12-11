// Run in the page that loaded the texture. The caller supplies the digest of
// the approved build artifact. Reading the timing buffer issues no requests.
export async function textureTimingReceipt(resourceUrl, contentSha256) {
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
  const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(url.href));
  return {
    responseStatus: entry.responseStatus, sameOrigin: true, workerStart: entry.workerStart,
    urlSha256: Array.from(new Uint8Array(hash), n => n.toString(16).padStart(2, "0")).join(""),
    sha256: contentSha256, navigationStartMs: performance.timeOrigin,
    responseEndMs: performance.timeOrigin + entry.responseEnd,
    encodedBodySize: entry.encodedBodySize, decodedBodySize: entry.decodedBodySize, transferSize: entry.transferSize,
  };
}
