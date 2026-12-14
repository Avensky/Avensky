import fittedHair from "../../../../packages/wardrobe-catalog/fitted-hair.json";
import tops from "../../../../packages/wardrobe-catalog/pack7-top-exports.json";
import { importHairFile, type HairExport } from "./previewHairFile";

export const packExports: HairExport[] = [...fittedHair.filter(style => style.previewFromFile), ...tops];
export const packExportForUrl = (url: string) => packExports.find(item => item.url === url);

/** Read one immutable object at a time from the private staging ZIP. */
export async function importWardrobePack(file: File, progress: (count: number) => void) {
  const { Unzip, UnzipInflate } = await import("fflate");
  const allowed = new Map(packExports.map(entry => ["objects/" + entry.sha256, entry]));
  if (file.size > 2 * [...allowed.values()].reduce((total, item) => total + item.size, 0)) throw Error("Choose the fitted wardrobe ZIP.");
  let count = 0;
  let pending: Promise<void>[] = [];
  const unzip = new Unzip(member => {
    const entry = allowed.get(member.name);
    if (!entry) return;
    if (member.originalSize !== entry.size) throw Error("The package has an incorrect size for " + entry.label + ".");
    allowed.delete(member.name);
    const chunks: ArrayBuffer[] = [];
    let size = 0;
    member.ondata = (error, bytes, last) => {
      if (error) throw error;
      size += bytes.length;
      if (size > entry.size) throw Error("The package differs from the catalog.");
      chunks.push(new Uint8Array(bytes).buffer);
      if (last) pending.push(importHairFile(entry, new Blob(chunks, { type: "model/gltf-binary" })).then(() => progress(++count)));
    };
    member.start();
  });
  unzip.register(UnzipInflate);
  const reader = file.stream().getReader();
  try {
    for (;;) {
      const { done, value } = await reader.read();
      unzip.push(value ?? new Uint8Array(), done);
      await Promise.all(pending);
      pending = [];
      if (done) break;
    }
  } finally { await reader.cancel(); }
  if (!count) throw Error("No matching fitted models were found in this ZIP.");
  return count;
}
