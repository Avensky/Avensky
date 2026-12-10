// Compare bindings conservatively. Only summaries leave the audit. A match
// still needs a decoder and renderer check before reusing a texture object.
function index(rows, i) {
  if (!Number.isSafeInteger(i) || i < 0 || !rows?.[i]) throw Error("Missing texture binding");
  return rows[i];
}

function choice(value, allowed) {
  if (!allowed.includes(value)) throw Error("Invalid texture setting");
  return value;
}

function pair(value) {
  if (!Array.isArray(value) || value.length !== 2 || !value.every(Number.isFinite))
    throw Error("Invalid UV transform");
  return value;
}

function profile(role, material, info, sampler, image) {
  const uv = info.extensions?.KHR_texture_transform ?? {};
  if (typeof uv !== "object" || Array.isArray(uv)) throw Error("Invalid UV transform");
  const channel = uv.texCoord ?? info.texCoord ?? 0;
  const rotation = uv.rotation ?? 0;
  const alpha = choice(material.alphaMode ?? "OPAQUE", ["OPAQUE", "MASK", "BLEND"]);
  const cutoff = alpha === "MASK" ? material.alphaCutoff ?? 0.5 : null;
  if (!Number.isSafeInteger(channel) || channel < 0 || !Number.isFinite(rotation) ||
      (alpha === "MASK" && (!Number.isFinite(cutoff) || cutoff < 0))) throw Error("Invalid texture profile");
  const wrap = v => choice(v ?? 10497, [33071, 33648, 10497]);
  // An unspecified filter is implementation-dependent. Keep it distinct.
  return JSON.stringify([
    role, image.mimeType, alpha, cutoff, channel, rotation,
    pair(uv.offset ?? [0, 0]), pair(uv.scale ?? [1, 1]),
    wrap(sampler.wrapS), wrap(sampler.wrapT),
    choice(sampler.magFilter ?? null, [null, 9728, 9729]),
    choice(sampler.minFilter ?? null, [null, 9728, 9729, 9984, 9985, 9986, 9987])
  ]);
}

export function textureRoles() {
  const bindings = new Map(), excluded = new Set();
  let slots = 0, unsupportedFiles = 0;
  function add(model, digests) {
    const extensions = item => Object.keys(item.extensions ?? {});
    const materials = model.materials ?? [];
    let unsupported = (model.extensionsUsed ?? []).some(name => name !== "KHR_texture_transform") ||
      [...materials, ...(model.textures ?? []), ...(model.samplers ?? []), ...model.images]
        .some(item => extensions(item).length);
    for (const material of materials) {
      const pbr = material.pbrMetallicRoughness ?? {};
      if (extensions(pbr).length) unsupported = true;
      for (const [role, info] of Object.entries({
        baseColor: pbr.baseColorTexture, metallicRoughness: pbr.metallicRoughnessTexture,
        normal: material.normalTexture, occlusion: material.occlusionTexture, emissive: material.emissiveTexture
      })) {
        if (info === undefined) continue;
        const texture = index(model.textures, info?.index);
        const sampler = texture.sampler === undefined ? {} : index(model.samplers, texture.sampler);
        if (extensions(info).some(name => name !== "KHR_texture_transform")) unsupported = true;
        if (texture.source === undefined && extensions(texture).length) continue;
        const image = index(model.images, texture.source);
        const digest = index(digests, texture.source);
        if (!["image/jpeg", "image/png"].includes(image.mimeType)) excluded.add(digest);
        if (!bindings.has(digest)) bindings.set(digest, []);
        bindings.get(digest).push(profile(role, material, info, sampler, image));
        slots++;
      }
    }
    // Even one unknown use can invalidate an otherwise matching digest.
    if (unsupported) {
      unsupportedFiles++;
      for (const digest of digests) excluded.add(digest);
    }
  }
  function summary() {
    let matching = 0, conflicting = 0, withheld = 0;
    for (const [digest, uses] of bindings) {
      if (uses.length < 2) continue;
      if (excluded.has(digest)) withheld++;
      else if (new Set(uses).size > 1) conflicting++;
      else matching++;
    }
    return { slots, matching, conflicting, withheld, unsupportedFiles };
  }
  return { add, summary };
}
