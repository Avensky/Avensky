import { createHash } from "node:crypto";

const EXPECTED_MAP = "binational_practice";
const EXPECTED_SOURCE_CLASS = "accepted-1to1-terrain-receipt";
const sha256 = bytes => createHash("sha256").update(bytes).digest("hex");

export function classifyTerrainSourceScope({
  sourcePath = null,
  sourceGitBlob = null,
  sourceBytes = null,
  receipt = null,
} = {}) {
  const historicalStock = sourcePath?.endsWith("binational_practice_colliders.json") === true;
  const base = {
    source_path: sourcePath,
    source_git_blob: sourceGitBlob,
    canonical: false,
  };
  if (!receipt || typeof receipt !== "object") {
    return {
      ...base,
      status: historicalStock ? "held-historical-stock-corpus" : "held-missing-terrain-receipt",
      reason: historicalStock
        ? "The stock collider corpus is not an accepted 1:1 terrain-tile/elevation receipt."
        : "No owner-approved terrain-tile/elevation receipt was supplied.",
    };
  }
  if (receipt.source_class !== EXPECTED_SOURCE_CLASS) {
    return {
      ...base,
      status: "held-unaccepted-source-class",
      reason: "Only an owner-approved accepted-1to1-terrain-receipt may establish source scope.",
      receipt_source_class: receipt.source_class ?? null,
    };
  }
  const required = [
    ["map_id", receipt.map_id === EXPECTED_MAP],
    ["horizontal_scale", receipt.horizontal_scale === 1],
    ["vertical_scale", receipt.vertical_scale === 1],
    ["coordinate_frame", typeof receipt.coordinate_frame === "string" && receipt.coordinate_frame.length > 0],
    ["terrain_revision", typeof receipt.terrain_revision === "string" && receipt.terrain_revision.length > 0],
    ["source_sha256", /^[0-9a-f]{64}$/.test(receipt.source_sha256 ?? "")],
  ];
  const missing = required.filter(([, ok]) => !ok).map(([name]) => name);
  if (missing.length) {
    return {
      ...base,
      status: "held-incomplete-terrain-receipt",
      reason: "The receipt is missing exact map, 1:1 scale, frame, revision, or byte digest fields.",
      missing,
    };
  }
  if (sourceBytes && sha256(sourceBytes) !== receipt.source_sha256) {
    return {
      ...base,
      status: "held-terrain-receipt-hash-mismatch",
      reason: "Receipt SHA-256 does not match the bytes being audited.",
      receipt_sha256: receipt.source_sha256,
      actual_sha256: sha256(sourceBytes),
    };
  }
  return {
    ...base,
    status: "source-scope-eligible",
    canonical: true,
    map_id: receipt.map_id,
    horizontal_scale: receipt.horizontal_scale,
    vertical_scale: receipt.vertical_scale,
    coordinate_frame: receipt.coordinate_frame,
    terrain_revision: receipt.terrain_revision,
    source_sha256: receipt.source_sha256,
  };
}
