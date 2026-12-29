import { vehicleAssetDefinition } from "../vehicles/assetCatalog.ts";
import { ASSET_ROUTE } from "./assetPaths.ts";

type Tier = {
  family: string; label: string; url: string; lod: number;
  size: number; start: number; length: number; sha256: string;
};

function tiers(id: string, label: string, length: number,
  pins: [number, number, string][]): Tier[] {
  const { model, lods } = vehicleAssetDefinition(id);
  const urls = [model, lods.medium, lods.far];
  return pins.map(([size, start, sha256], lod) => {
    const url = urls[lod];
    if (!url) throw Error("Missing aircraft detail level");
    return { family: "Aircraft detail levels", label, url, lod, size, start, length, sha256 };
  });
}

// Original GLB length, first embedded PNG offset and complete GLB digest.
// Each aircraft has one contiguous block of three 2048² images including padding.
// The two jets have geometry after the images, so their suffixes must be read too.
export const aircraftTiers = [
  ...tiers("military-helicopter-highpoly", "Military helicopter", 7606496, [
    [8938548, 1332052, "f5bbbb27ae4bd735c66735c506f9495c45ce27f5a625065bcdca5ef148869b0d"],
    [8287940, 681444, "027dba4eb912d4012021fdc2599f8555ea73271ef28b9ef443a63e15cd438836"],
    [7890500, 284004, "d4771b8331a104ca61190b4b0bb735821d5763ccdf1f37940814c0b5d52d19fe"],
  ]),
  ...tiers("f16", "F-16", 10528320, [
    [11803816, 544084, "bb21f277de4874fa2ce8893005139dadf0d941d78b73f6751907d5dcbfcd65a7"],
    [11245620, 305492, "1221849896f03b115ac0594c2db5e52dda4a0f6296d0f6d48353f591b56fc990"],
    [10848392, 142356, "4f23992de473376675207b09af277b351b991c008a0e1b702848dbd8abfe9e20"],
  ]),
  ...tiers("rafale", "Rafale", 9921244, [
    [11643572, 693384, "8ef976189142b190c8c27095aec94f3113a0766b32b690b07699883c0a3a9cb7"],
    [10915516, 402936, "1c525a4e0dc24fdc3b0b5e8e01dbb9380959f1d2e786f953f27721d3b69c3285"],
    [10367132, 179920, "b378ba1423ab5144abd956e58a10d2475b5997488dfd8f2f01fa8ba2a98a9ab7"],
  ]),
];

async function matches(bytes: ArrayBuffer, digest: string) {
  const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
  return Array.from(hash, n => n.toString(16).padStart(2, "0")).join("") === digest;
}

class InvalidRange extends Error {}

/** Scope to one open inspector entry. Only one copied block survives a tier
 * switch. It cannot retain another GLB's geometry or outlive this selection.
 * A cold load and every reconstruction are verified before decoding. */
export function createAircraftReader(release: string, request: typeof fetch = fetch,
  plans: readonly Tier[] = aircraftTiers) {
  if (!/^[a-f0-9]{64}$/.test(release)) throw Error("Invalid aircraft release");
  let cached: { aircraft: string; block: Uint8Array } | undefined;

  return async (url: string, signal: AbortSignal) => {
    signal.throwIfAborted();
    const tier = plans.find(row => row.url === url);
    if (!tier) throw Error("Unknown aircraft detail level");
    const { start, length, size, sha256 } = tier;
    const end = start + length;
    if (!(start >= 20 && length > 0 && end <= size)) throw Error("Invalid texture bounds");
    const aircraft = url.slice(0, url.lastIndexOf("/"));
    const route = ASSET_ROUTE + "/" + release + url;
    const options = { mode: "same-origin", credentials: "same-origin", redirect: "error", signal } as const;
    const saved = cached?.aircraft === aircraft && cached.block.byteLength === length ? cached.block : null;
    if (saved) {
      const controller = new AbortController();
      const abort = () => controller.abort();
      signal.addEventListener("abort", abort, { once: true });
      const bytes = new Uint8Array(size);
      bytes.set(saved, start);
      // Half-open intervals internally. HTTP ranges include the final byte.
      const range = async (lo: number, hi: number) => {
        const response = await request(route, { ...options, signal: controller.signal, cache: "no-store",
          headers: { Range: "bytes=" + lo + "-" + (hi - 1) } });
        if (response.status !== 206 || response.headers.get("content-range") !== "bytes " + lo + "-" + (hi - 1) + "/" + size ||
            response.headers.get("content-length") !== String(hi - lo) || response.headers.has("content-encoding")) {
          await response.body?.cancel();
          if ([200, 206, 416, 502].includes(response.status)) throw new InvalidRange();
          throw Error("Aircraft range request denied or unavailable");
        }
        const data = await response.arrayBuffer().catch(() => {
          signal.throwIfAborted();
          throw new InvalidRange();
        });
        if (data.byteLength !== hi - lo) throw new InvalidRange();
        bytes.set(new Uint8Array(data), lo);
      };
      try {
        await Promise.all([range(0, start), ...(end < size ? [range(end, size)] : [])]);
        if (!await matches(bytes.buffer, sha256)) throw new InvalidRange();
        signal.throwIfAborted();
        return { bytes: bytes.buffer, mode: "shared" as const, transferred: size - length };
      } catch (error) {
        controller.abort();
        signal.throwIfAborted();
        if (!(error instanceof InvalidRange)) throw error;
        // A proxy may ignore a Range request. Retry the complete object once,
        // never treating a mismatching response as a usable partial file.
        cached = undefined;
      } finally {
        signal.removeEventListener("abort", abort);
      }
    }

    const full = await request(route, { ...options, cache: saved ? "no-store" : "default" });
    if (full.status !== 200 || full.headers.has("content-range") || full.headers.has("content-encoding") ||
        full.headers.get("content-length") !== String(size)) {
      await full.body?.cancel();
      throw Error("Invalid aircraft response");
    }
    const bytes = await full.arrayBuffer();
    if (bytes.byteLength !== size || !await matches(bytes, sha256)) throw Error("Aircraft checksum mismatch");
    signal.throwIfAborted();
    cached = { aircraft, block: new Uint8Array(bytes.slice(start, end)) };
    return { bytes, mode: saved ? "fallback" as const : "full" as const, transferred: size };
  };
}
