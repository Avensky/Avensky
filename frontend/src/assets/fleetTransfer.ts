import entries from "../../scripts/staging-fleet-transfer.json" with { type: "json" };
import { assetAvailable, assetUrl, stagingAssetsEnabled } from "./runtimeAssets.ts";
import { roadMetadata, type StagingTestVehicle } from "../vehicles/stagingTestVehicles.ts";

// The selector resolves the normal GLB first. Only these exact pairs may
// take the smaller transport. MX-5 expands to its previously packed GLB.
const profiles = [
  { slug: "miata-mx5-mx5",
    inputSize: 27829120, inputSha: "b07899b24c1fa80741006e02c1b019df82513ac30abb082f9bc1c61482dea6dd",
    size: 13651324, sha: "62c1d771d9693f354d223a9191de57095605a4a83f4f52dd7739db7f6099b3da" },
  { slug: "wrx-sti-sti",
    inputSize: 23601548, inputSha: "f5900d22dc56231bb71c2efce29f768e157f70bceaaf7cb5d2e4f181beef9111",
    size: 12565524, sha: "66e3b6c1c97781a7eaf0ad2a1b9ddac2894cc04f3ea1d8646c6e94f39c50a994" },
  { slug: "wrangler-adventure-rubicon",
    inputSize: 21660176, inputSha: "80c003d7dce2babf8501022ec61e0cffaad94f7812439b5b3b2ffbbd71842743",
    size: 9140147, sha: "f1f7d1578252517d63e9ada21f00d90e9807c5563a5cf221bef02618598c53f5" },
  { slug: "granvia-hybrid",
    inputSize: 20145076, inputSha: "8bc5c3c64c4c9e97219e734b780c45b23499e7cbb54eee9345698ef6d87ba860",
    size: 12345349, sha: "83c65402d6ffcb4e7b42fdf0f5a5e769a65b4acf56e669fe4c7d2b185f7c88ae" },
  { slug: "trueno-ae86-1985",
    inputSize: 14424844, inputSha: "6d27fee92ae80e22cc2bb3235acf58cd23ce84f3da692af50a4d18ef5607905b",
    size: 8135754, sha: "0ad5b8a3e58de74f221896f48622b0c46f866adffeaae9f2d7fe978ed24306f7" },
  { slug: "corvette-stingray-c8-2019",
    inputSize: 10207272, inputSha: "4b1a41c287bb09b08391de94a5f0a50c3882f2100029aaa4386c5ea2b5070725",
    size: 6659738, sha: "dc03163f2e6b07e3de2840f7e81e6ee81297051851b693ade24485321ae28d95" },
];

export function drivingTransfer(vehicle: Pick<StagingTestVehicle, "id" | "url">, model: string) {
  if (!stagingAssetsEnabled || typeof DecompressionStream !== "function" || !globalThis.crypto?.subtle) return;
  const spec = profiles.find(item => "review-" + item.slug === vehicle.id);
  const source = roadMetadata.get(vehicle.id);
  if (!spec || !source || source.url !== vehicle.url ||
      source.url !== "/models/staging-evaluation/vehicles/normalized/" + spec.slug + ".glb" ||
      !assetAvailable(source.url) || !assetAvailable(model)) return;
  const dir = "/models/staging-driving/" + spec.slug;
  if (spec.slug === "miata-mx5-mx5") {
    // drivingModelUrl has checked both the original and packed release pins.
    if (model !== dir + "-packed.glb") return;
  } else if (model !== source.url || source.sha256 !== spec.inputSha || source.size !== spec.inputSize) return;
  const pin = entries.find(row => row.url === dir + "-lossless.bin");
  if (!pin || pin.sha256 !== spec.sha || pin.size !== spec.size || !assetAvailable(pin.url)) return;
  return { pin, model, size: spec.inputSize, sha256: spec.inputSha };
}

export type DrivingTransfer = NonNullable<ReturnType<typeof drivingTransfer>>;

async function check(bytes: ArrayBuffer, expected: string) {
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
  if (Array.from(digest, b => b.toString(16).padStart(2, "0")).join("") !== expected)
    throw Error("Fleet transfer checksum mismatch");
}

// Bound the expansion by the approved GLB length. Never pass a partial or
// oversized model to Three. Keep the bytes of all embedded images intact.
export async function expandFleetModel(bytes: ArrayBuffer, spec: DrivingTransfer) {
  if (bytes.byteLength !== spec.pin.size) throw Error("Fleet transfer length mismatch");
  await check(bytes, spec.pin.sha256);
  const output = new Uint8Array(spec.size);
  const reader = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip")).getReader();
  let offset = 0;
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      if (value.length > output.length - offset) throw Error("Oversized driving model");
      output.set(value, offset);
      offset += value.length;
    }
  } catch (e) {
    await reader.cancel().catch(() => {});
    throw e;
  } finally {
    reader.releaseLock();
  }
  if (offset !== spec.size) throw Error("Incomplete driving model");
  await check(output.buffer, spec.sha256);
  return output.buffer;
}

export async function readFleetTransfer(spec: DrivingTransfer, fresh = false) {
  const response = await fetch(assetUrl(spec.pin.url), {
    credentials: "same-origin", mode: "same-origin", redirect: "error", signal: AbortSignal.timeout(180000),
    cache: fresh ? "no-store" : "default",
  });
  if (response.status !== 200 || response.headers.has("content-encoding") || response.headers.has("content-range") ||
      response.headers.get("content-length") !== String(spec.pin.size))
    throw Error("Unexpected fleet transfer response");
  const bytes = await expandFleetModel(await response.arrayBuffer(), spec);
  return { bytes, url: assetUrl(spec.model) };
}

