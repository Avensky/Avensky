import sharp from 'sharp';

// Keep the full mesh. Cap embedded atlases in memory for the 512 px bake only.
// Change image views in a disposable working buffer only.
export async function portraitTextures(raw) {
  const length = raw.readUInt32LE(12);
  const doc = JSON.parse(raw.toString('utf8', 20, 20 + length));
  if (!doc.images?.length || doc.buffers.length !== 1) return raw;
  const src = raw.subarray(length + 28);
  const seen = new Set();
  const pad = n => (4 - n % 4) % 4;
  for (const image of doc.images) {
    if (seen.has(image.bufferView)) continue;
    const view = doc.bufferViews[image.bufferView];
    if (!view || !['image/png','image/jpeg','image/webp'].includes(image.mimeType)) continue;
    seen.add(image.bufferView);
    const start = view.byteOffset ?? 0;
    const input = sharp(src.subarray(start, start + view.byteLength));
    const {width,height} = await input.metadata();
    if (Math.max(width,height) <= 768) continue;
    const bytes = await input.resize(768,768,{fit:'inside'}).webp({quality:90,effort:1}).toBuffer();
    if (bytes.length > view.byteLength) continue;
    for (const other of doc.images) if (other.bufferView === image.bufferView) other.mimeType = "image/webp";
    bytes.copy(src,start);
    view.byteLength = bytes.length;
  }
  const json = Buffer.from(JSON.stringify(doc));
  const next = json.length + pad(json.length);
  const header = Buffer.from(raw.subarray(0,20));
  header.writeUInt32LE(28 + next + src.length,8);
  header.writeUInt32LE(next,12);
  return Buffer.concat([header,json,Buffer.alloc(next-json.length,32),raw.subarray(20+length)]);
}
