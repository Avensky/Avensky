type Digest = { size: number; sha256: string };

async function check(bytes: ArrayBuffer, expected: string) {
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
  if (Array.from(digest, b => b.toString(16).padStart(2, "0")).join("") !== expected)
    throw Error("Fleet transfer checksum mismatch");
}

// Bound the expansion by the approved GLB length. Never pass a partial or
// oversized model to Three. Keep the bytes of all embedded images intact.
export async function expandFleetModel(bytes: ArrayBuffer, spec: Digest & { pin: Digest }) {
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
