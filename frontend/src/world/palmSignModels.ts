import { BufferGeometry, Float32BufferAttribute, Vector3 } from "three";
import { assetAvailable, assetUrl, stagingAssetsEnabled } from "../assets/runtimeAssets.ts";

// One revision of the Exterior Props Library. The triangle selections below
// belong to these exact views, not to an arbitrary later export of the pack.
const pack = "/models/staging-evaluation/world/street-props/exterior-props-library.glb";
const board = {
  start: 32321096, size: 13140,
  sha: "2f91524c067a1592c2c6479e95b021a8dc15388b434e4988ba9d31ad97ec37fc",
};
const stop = {
  start: 31590368, size: 12744,
  sha: "45de99f75c90060fa0527d955fea3dc013d1959cfc9c8e5ee2634b2c1ba4de40",
};

async function read({start, size, sha}: typeof board, signal: AbortSignal) {
  const range = `${start}-${start + size - 1}`;
  const response = await fetch(assetUrl(pack), {signal, headers: {Range: "bytes=" + range}});
  if (response.status !== 206 || response.headers.get("Content-Range") !== `bytes ${range}/50388424`) {
    // A gateway ignoring Range must not download the 50 MB scene per sign.
    await response.body?.cancel();
    throw Error("Exterior sign range unavailable");
  }
  const bytes = await response.arrayBuffer();
  if (bytes.byteLength !== size) throw Error("Incomplete exterior sign");
  const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
  if (Array.from(hash, n => n.toString(16).padStart(2, "0")).join("") !== sha)
    throw Error("Exterior sign revision mismatch");
  return bytes;
}

// Each view stores uint16 triangles followed by interleaved float32 XYZ/UV.
// Keep hard edges between the rim, face and backing. The street renderer
// supplies local legends in place of the original billboard and raised type.
function triangles(bytes: ArrayBuffer, offset: number, indexBytes: number, ranges: [number, number][]) {
  const indices = new Uint16Array(bytes, offset, indexBytes / 2);
  const vertices = new Float32Array(bytes, offset + indexBytes);
  const xyz: number[] = [];
  for (const [first, count] of ranges) {
    for (let i = first * 3; i < (first + count) * 3; i++) {
      const k = indices[i] * 5;
      xyz.push(vertices[k], vertices[k + 1], vertices[k + 2]);
    }
  }
  return xyz;
}

function fit(xyz: number[], yaw = 0) {
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(xyz, 3));
  geometry.rotateY(yaw).center();
  const size = geometry.boundingBox!.getSize(new Vector3());
  geometry.scale(1 / size.x, 1 / size.y, 1 / size.z);
  geometry.computeVertexNormals();
  return geometry;
}

export async function loadPalmSignModels(signal: AbortSignal) {
  if (signal.aborted || !stagingAssetsEnabled || !assetAvailable(pack)) return;
  const [guide, octagon] = await Promise.all([read(board, signal), read(stop, signal)]);
  if (signal.aborted) return;

  // Highway Board (140) has paired signs on both sides of one mast.
  // Take the wider +X panel from 540 and its matching metal frame from
  // 541. Rotate to the same local +Z front as the Downtown street plate.
  const panel = triangles(guide, 0, 48, [[3, 1], [7, 1]]);
  const frame = triangles(guide, 368, 2412, [[36, 9], [200, 9]]);
  // Stop Sign.1 (504) keeps its eight-sided rim, disc and rear surface.
  // Its pole is separate so each street plan controls mounting height.
  const disc = triangles(octagon, 0, 2904, [[404, 16], [434, 32]]);
  return {board: fit([...panel, ...frame], -Math.PI / 2), stop: fit(disc)};
}
