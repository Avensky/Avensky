// Imported only by the authenticated staging delivery check. The game does
// not fetch any extra model, and the page never accepts a user-supplied URL.
export const deliveryModels = [
  { label: "Mini", url: "/models/vehicles/land/compact-cars/mini/model.glb",
    sha256: "94e73a3770b3b8b393d3d4014cb3b53c77d633ca4ed6ee61c8635f3056415013", size: 15579372 },
  { label: "Hornet", url: "/models/vehicles/flying/drones/hornet-quadcopter/model.glb",
    sha256: "b6ab51b102d57bbcaf79cba268a5a9511af376b5d3f3400df2d372cf63d1630a", size: 129276 },
  { label: "Coast 86 core", url: "/models/vehicles/land/sports-cars/coast-86-core/model.glb",
    sha256: "06ed82850ccfa244f7f3c12012f0e3b38cfe4756bead0d0b6659c9dcbb060e9f", size: 2782060 },
  { label: "Coast 86 panels", url: "/models/vehicles/land/sports-cars/coast-86-panels/model.glb",
    sha256: "966c737978b7456f0b724079f8f5d9481d41129fc67b736486d5880ddb8bf5fe", size: 4259860 },
] as const;

type Pin = { url: string; sha256: string; size: number };
const options = { mode: "same-origin", credentials: "same-origin", redirect: "error", cache: "no-store" } as const;

export async function verifyStagingRevision(commit: string, garage: string, request = fetch) {
  const [build, runtime] = await Promise.all(["/review-build.json", "/images/garage-runtime.json"].map(
    url => request(url, { ...options, signal: AbortSignal.timeout(15_000) })
  ));
  if (build.status !== 200 || runtime.status !== 200 || !/^[0-9a-f]{40}$/.test(commit)
      || (await build.json()).commit !== commit || (await runtime.json()).model !== garage) {
    throw new Error("Staging revision mismatch");
  }
}

export async function verifyStagingGlb(pin: Pin, releaseId: string, request = fetch, inspect?: (bytes: ArrayBuffer) => Promise<void>) {
  if (!/^[a-f0-9]{64}$/.test(releaseId) || !/^\/models\/vehicles\/[a-z0-9-]+\/[a-z0-9-]+\/[a-z0-9-]+\/model\.glb$/.test(pin.url)) {
    throw new Error("Invalid staging model route");
  }
  const route = "/__staging-assets/" + releaseId + pin.url;
  const first = await request(route, { ...options, headers: { Range: "bytes=0-19" }, signal: AbortSignal.timeout(30_000) });
  if (first.status !== 206 || first.headers.get("content-range") !== "bytes 0-19/" + pin.size ||
      first.headers.get("content-length") !== "20" || first.headers.has("content-encoding")) {
    throw new Error("Range request failed");
  }
  const header = new Uint8Array(await first.arrayBuffer());
  if (header.length !== 20) throw new Error("Truncated range");
  const view = new DataView(header.buffer);
  if (view.getUint32(0,true) !== 0x46546c67 || view.getUint32(4,true) !== 2 ||
      view.getUint32(8,true) !== pin.size || view.getUint32(16,true) !== 0x4e4f534a ||
      view.getUint32(12,true) < 4 || view.getUint32(12,true) > pin.size - 20) {
    throw new Error("Invalid GLB header");
  }
  const full = await request(route, { ...options, signal: AbortSignal.timeout(90_000) });
  if (full.status !== 200 || full.headers.has("content-range") || full.headers.has("content-encoding") ||
      full.headers.get("content-length") !== String(pin.size)) throw new Error("Full request failed");
  const bytes = await full.arrayBuffer();
  const prefix = new Uint8Array(bytes, 0, Math.min(20, bytes.byteLength));
  if (bytes.byteLength !== pin.size || !header.every((v, i) => v === prefix[i])) {
    throw new Error("Full GLB and range disagree");
  }
  const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
  const hex = Array.from(hash, value => value.toString(16).padStart(2, "0")).join("");
  if (pin.sha256 !== hex) throw new Error("SHA-256 mismatch");
  await inspect?.(bytes);
  return { size: bytes.byteLength, sha256: hex };
}
