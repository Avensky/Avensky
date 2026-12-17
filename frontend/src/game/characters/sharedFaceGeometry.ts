import type { BufferAttribute, BufferGeometry, InterleavedBufferAttribute } from "three";

type Attribute = BufferAttribute | InterleavedBufferAttribute;
type Entry = { inputs: readonly unknown[]; geometry: BufferGeometry; owners: number };

// Only live actors retain derived GPU geometry. The downloaded source belongs
// to the GLTF cache; this table never disposes or edits it.
const faces = new WeakMap<BufferGeometry, Map<string, Entry>>();

function inputRevision(source: BufferGeometry) {
  const revision: unknown[] = [source.drawRange.start, source.drawRange.count, source.morphTargetsRelative];
  const append = (name: string, attribute: Attribute | null | undefined) => {
    revision.push(name, attribute);
    if (!attribute) return;
    const interleaved = "isInterleavedBufferAttribute" in attribute && attribute.isInterleavedBufferAttribute;
    const storage = interleaved ? attribute.data : attribute as BufferAttribute;
    revision.push(storage.array, storage.version, attribute.itemSize, attribute.count, attribute.normalized,
      attribute.name, interleaved ? attribute.data.stride : undefined, interleaved ? attribute.offset : undefined);
  };
  append("index", source.index);
  for (const name of Object.keys(source.attributes).sort()) append(name, source.attributes[name]);
  for (const name of Object.keys(source.morphAttributes).sort()) {
    const attributes = source.morphAttributes[name as keyof typeof source.morphAttributes];
    revision.push("morph", name, attributes?.length);
    attributes?.forEach((attribute, index) => append(`${name}:${index}`, attribute));
  }
  for (const group of source.groups) revision.push("group", group.start, group.count, group.materialIndex);
  return revision;
}

/**
 * Share immutable procedural face geometry, never skeletons or morph weights.
 * Callers must not mutate a leased result. Sources are cached GLTF geometry;
 * an intentional source edit must replace its attribute or mark needsUpdate,
 * following Three's normal GPU update contract. No vertex scan runs on a hit.
 */
export function acquireSharedFaceGeometry(source: BufferGeometry, variant: string, create: () => BufferGeometry) {
  let variants = faces.get(source);
  if (!variants) faces.set(source, variants = new Map());
  const inputs = inputRevision(source);
  let entry = variants.get(variant);
  if (!entry || entry.inputs.length !== inputs.length || !inputs.every((input, index) => Object.is(input, entry!.inputs[index]))) {
    // A revised source may coexist with actors using its previous revision.
    // Their release callbacks retain the old entry until its last owner leaves.
    entry = { inputs, geometry: create(), owners: 0 };
    variants.set(variant, entry);
  }
  entry.owners++;
  const acquired = entry;
  let released = false;
  return {
    geometry: acquired.geometry,
    release() {
      if (released) return;
      released = true;
      if (--acquired.owners) return;
      acquired.geometry.dispose();
      if (variants.get(variant) === acquired) variants.delete(variant);
      if (!variants.size && faces.get(source) === variants) faces.delete(source);
    },
  };
}
