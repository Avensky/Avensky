// Read the ZIP directory and only the catalogued GLBs. The full city download also
// contains large FBX-independent preview resources that the game never needs.
const MAX_MODEL_BYTES = 32 * 1024 * 1024;
const MAX_DIRECTORY_BYTES = 4 * 1024 * 1024;
const invalidZip = () => Error("Choose the original American Cities ZIP or its extracted GLB files.");

type SelectedFile = Blob & { name: string };
type Member = { name: string; blob: () => Promise<Blob> };
export type CityModelFile = { name: string; hash: string };
type SaveModel = (hash: string, blob: Blob) => Promise<void>;

export async function cityModelDigest(bytes: ArrayBuffer) {
  return Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)),
    byte => byte.toString(16).padStart(2, "0")).join("");
}

async function zipMembers(zip: Blob, allowed: Set<string>): Promise<Member[]> {
  const tail = new DataView(await zip.slice(-65557).arrayBuffer());
  let end = tail.byteLength - 22;
  for (; end >= 0; end--) {
    if (tail.getUint32(end, true) === 0x06054b50 &&
        end + 22 + tail.getUint16(end + 20, true) === tail.byteLength) break;
  }
  if (end < 0 || tail.getUint16(end + 4, true) || tail.getUint16(end + 6, true)) throw invalidZip();
  const length = tail.getUint32(end + 12, true);
  const start = tail.getUint32(end + 16, true);
  const count = tail.getUint16(end + 10, true);
  if (length > MAX_DIRECTORY_BYTES || start + length > zip.size) throw invalidZip();
  const data = await zip.slice(start, start + length).arrayBuffer();
  const dir = new DataView(data);
  const members: Member[] = [];
  const decoder = new TextDecoder();
  let pos = 0;
  for (let index = 0; index < count; index++) {
    if (pos + 46 > length || dir.getUint32(pos, true) !== 0x02014b50) throw invalidZip();
    const nameLength = dir.getUint16(pos + 28, true);
    const next = pos + 46 + nameLength + dir.getUint16(pos + 30, true) + dir.getUint16(pos + 32, true);
    if (next > length) throw invalidZip();
    const path = decoder.decode(new Uint8Array(data, pos + 46, nameLength)).split("/");
    const name = path.at(-1)!;
    const foliage = name === "Neighborhood-Shade-Tree.glb" && path.slice(-3, -1).join("/") === "reusable-props/foliage";
    const included = (path.length === 1 || path.at(-2) === "assets" || foliage) && allowed.has(name);
    if (included) {
      const method = dir.getUint16(pos + 10, true);
      const compressed = dir.getUint32(pos + 20, true);
      const size = dir.getUint32(pos + 24, true);
      const local = dir.getUint32(pos + 42, true);
      if (dir.getUint16(pos + 8, true) & 1 || (method !== 0 && method !== 8) ||
          !size || size > MAX_MODEL_BYTES || compressed > MAX_MODEL_BYTES || local + 30 > start) throw invalidZip();
      members.push({name, blob: async () => {
        const header = new DataView(await zip.slice(local, local + 30).arrayBuffer());
        if (header.getUint32(0, true) !== 0x04034b50) throw invalidZip();
        const body = local + 30 + header.getUint16(26, true) + header.getUint16(28, true);
        if (body + compressed > start) throw invalidZip();
        const packed = zip.slice(body, body + compressed);
        if (method === 0) {
          if (compressed !== size) throw invalidZip();
          return packed;
        }
        const reader = packed.stream().pipeThrough(new DecompressionStream("deflate-raw")).getReader();
        const bytes = new Uint8Array(size);
        let written = 0;
        try {
          for (;;) {
            const { done, value } = await reader.read();
            if (done) break;
            if (written + value.length > size) throw invalidZip();
            bytes.set(value, written);
            written += value.length;
          }
        } finally { await reader.cancel(); }
        if (written !== size) throw invalidZip();
        return new Blob([bytes], { type: "model/gltf-binary" });
      }});
    }
    pos = next;
  }
  return members;
}

export async function verifyCityFiles(
  chosen: readonly SelectedFile[], catalog: readonly CityModelFile[], save: SaveModel,
  progress?: (current: number, total: number) => void,
): Promise<number> {
  const byName = new Map(catalog.map(file => [file.name, file.hash]));
  const allowed = new Set(byName.keys());
  const members: Member[] = [];
  for (const file of chosen) {
    if (/\.zip$/i.test(file.name)) members.push(...await zipMembers(file, allowed));
    else if (allowed.has(file.name)) members.push({name: file.name, blob: async () => file});
  }
  if (!members.length) throw Error("No matching city models found. Choose the American Cities ZIP or its extracted building, prop or tree GLBs.");
  const hashes = new Set<string>();
  for (const [i, member] of members.entries()) {
    progress?.(i + 1, members.length);
    const blob = await member.blob();
    if (blob.size > MAX_MODEL_BYTES) throw Error(member.name + " exceeds the city model size limit.");
    const hash = await cityModelDigest(await blob.arrayBuffer());
    if (hash !== byName.get(member.name)) throw Error(member.name + " does not match this city revision. Choose the original file.");
    if (!hashes.has(hash)) {
      await save(hash, blob);
      hashes.add(hash);
    }
  }
  return hashes.size;
}
