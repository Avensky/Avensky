/**
 * Isolated BRZ experiment. Never register this reader for other garage assets.
 * Retain original GLB header, JSON, binary data and even alignment padding.
 * A part is a transport payload, not a standalone GLB. Keep parts private.
 * Use splitBrz(new Uint8Array(source)) at build time. Serve the returned
 * byte arrays independently in order (exterior, equipment, cabin). Verify
 * restoreBrz(parts) matches the source, and pin lengths and digests to it.
 * The client reads only the missing parts when promote(0/1/2) is requested.
 * See brz-progressive.test.mjs for the client contract.
 */
const shell = 0, equipment = 1, cabin = 2;

function stage(name) {
  const n = Number(/^Mesh(\d+)_/.exec(name)?.[1]);
  if ((n >= 115 && n <= 139 && n !== 122 && n !== 126) || n === 162) return cabin;
  if ((n >= 84 && n <= 114) || (n >= 175 && n <= 181) || n === 44 || n === 80 || n >= 196 ||
      /^(ENGINE|HOOD_(ARM|FRAME|LATCH)|TRUNK_ARMS|MUFFLER|WINDSHIELD_WIPERS)/.test(name)) return equipment;
  return shell;
}

function check(ok, message) {
  if (!ok) throw new Error('BRZ preview: ' + message);
}

function plan(header) {
  const dv = new DataView(header.buffer, header.byteOffset, header.byteLength);
  check(header.length >= 28 && dv.getUint32(0, true) === 0x46546c67 &&
    dv.getUint32(4, true) === 2 && dv.getUint32(16, true) === 0x4e4f534a, 'GLB 2 header required');
  const end = 20 + dv.getUint32(12, true), start = end + 8, total = dv.getUint32(8, true);
  check(start <= header.length && dv.getUint32(end + 4, true) === 0x004e4942 &&
    dv.getUint32(end, true) === total - start, 'invalid BIN extent');
  const doc = JSON.parse(new TextDecoder().decode(header.subarray(20, end)));
  check(doc.buffers.length === 1 && !doc.buffers[0].uri && !doc.images?.some(image => image.uri) &&
    doc.scenes.length === 1 && !doc.animations?.length && !doc.skins?.length && !doc.cameras?.length,
    'requires a self-contained static BRZ');
  const hasMesh = name => doc.nodes.some(node => node.name === name && node.mesh !== undefined);
  const wheel = doc.nodes.find(node => node.name === 'WHEEL_FL');
  const packedWheel = wheel?.children?.some(i =>
    doc.nodes[i]?.name === 'WHEEL_FL_Detail' && doc.nodes[i].mesh !== undefined);
  check(['HOOD', 'ENGINE', 'Mesh128_black1_0'].every(hasMesh) &&
    (hasMesh('WHEEL_FL') || packedWheel), 'unsupported BRZ layout');
  const owners = doc.bufferViews.map(() => cabin);
  const own = (i, level) => {
    check(Number.isInteger(i) && i >= 0 && i < owners.length, 'unknown view');
    owners[i] = Math.min(owners[i], level);
  };
  function textures(obj, level) {
    for (const [key, value] of Object.entries(obj ?? {})) {
      if (!value || typeof value !== 'object' || key === 'extras') continue;
      if (!key.endsWith('Texture')) { textures(value, level); continue; }
      const tex = doc.textures[value.index];
      for (const source of [tex, ...Object.values(tex.extensions ?? {})]) {
        if (source.source !== undefined) own(doc.images[source.source].bufferView, level);
      }
    }
  }
  const levels = doc.nodes.map(node => {
    if (node.mesh === undefined) return shell;
    check(!node.children?.length && !node.extensions?.EXT_mesh_gpu_instancing, 'unsupported mesh graph');
    const level = stage(node.name);
    for (const primitive of doc.meshes[node.mesh].primitives) {
      check(!primitive.targets, 'unsupported morph targets');
      const draco = primitive.extensions?.KHR_draco_mesh_compression;
      if (draco) own(draco.bufferView, level);
      for (const a of [primitive.indices, ...Object.values(primitive.attributes)]) {
        if (a === undefined) continue;
        const accessor = doc.accessors[a];
        check(!accessor.sparse, 'unsupported sparse data');
        if (accessor.bufferView !== undefined) own(accessor.bufferView, level);
      }
      textures(doc.materials?.[primitive.material], level);
    }
    return level;
  });
  const parents = new Map();
  doc.nodes.forEach((node, i) => node.children?.forEach(child => parents.set(child, i)));
  const order = [[], [], []];
  levels.forEach((level, i) => {
    if (!level) return;
    check(parents.has(i) && levels[parents.get(i)] === shell, 'unanchored module');
    order[level].push(i);
  });
  const sizes = [start, 0, 0];
  // Assign each view and following padding to the earliest consumer.
  const ranges = doc.bufferViews.map((view, i, all) => {
    const source = start + (view.byteOffset ?? 0);
    const stop = i + 1 === all.length ? total : start + all[i + 1].byteOffset;
    check(view.buffer === 0 && !view.extensions && (i || source === start) &&
      source + view.byteLength <= stop && stop <= total, 'unsupported view layout');
    const level = owners[i], offset = sizes[level];
    sizes[level] += stop - source;
    return { level, source, stop, offset, length: view.byteLength };
  });
  check(sizes.every(n => n > 0) && sizes.reduce((a, b) => a + b) === total, 'missing part');
  return { doc, levels, parents, order, sizes, ranges, start, total };
}

export function splitBrz(bytes) {
  const layout = plan(bytes);
  check(bytes.length === layout.total, 'incomplete source');
  const parts = layout.sizes.map(n => new Uint8Array(n));
  parts[0].set(bytes.subarray(0, layout.start));
  for (const r of layout.ranges) parts[r.level].set(bytes.subarray(r.source, r.stop), r.offset);
  return parts;
}

export function restoreBrz(parts) {
  const layout = plan(parts[0]);
  check(parts.length === 3 && parts.every((p, i) => p.length === layout.sizes[i]), 'wrong part lengths');
  const bytes = new Uint8Array(layout.total);
  bytes.set(parts[0].subarray(0, layout.start));
  for (const r of layout.ranges) {
    bytes.set(parts[r.level].subarray(r.offset, r.offset + r.stop - r.source), r.source);
  }
  return bytes;
}

/**
 * One parser, one renderer-owned scene and one read per part. Supply a fresh
 * GLTFLoader and an authenticated, digest-checking reader returning Uint8Array.
 * Abandon the whole session on decode failure. Network errors can be retried.
 * Caller owns GLTF/decoder disposal and the lifecycle of the committed scene.
 */
export function brzProgressive({ loader, read, commit }) {
  const controller = new AbortController(), { signal } = controller;
  let level = -1, layout, model, pending, failed;
  const chunks = [];
  async function advance(index) {
    const bytes = await read(index, signal);
    signal.throwIfAborted();
    if (!index) layout = plan(bytes);
    check(bytes.length === layout.sizes[index], 'wrong part length');
    chunks[index] = bytes;
    try {
      if (index === shell) {
        const { doc, levels, ranges } = layout;
        const initial = { ...doc, nodes: doc.nodes.map(n => n.children ?
          { ...n, children: n.children.filter(child => levels[child] === shell) } : n) };
        const plugin = () => ({
          name: 'AVENSKY_brz_parts',
          loadBufferView(i) {
            signal.throwIfAborted();
            const { level, offset, length } = ranges[i];
            const part = chunks[level];
            check(part, 'premature part request');
            // Draco transfers its input to a worker. Keep the transport payload intact.
            return Promise.resolve(new Uint8Array(part.subarray(offset, offset + length)).buffer);
          },
        });
        loader.register(plugin);
        try { model = await loader.parseAsync(JSON.stringify(initial), ''); }
        finally { loader.unregister(plugin); }
      } else {
        const group = await Promise.all(layout.order[index].map(async i => ({
          anchor: await model.parser.getDependency('node', layout.parents.get(i)),
          node: await model.parser.getDependency('node', i),
        })));
        signal.throwIfAborted();
        for (const { anchor, node } of group) anchor.add(node);
        model.scene.updateMatrixWorld(true);
      }
      signal.throwIfAborted();
      level = index;
      commit(model.scene, index, bytes.length);
    } catch (error) {
      failed = error;
      throw error;
    } finally {
      // All consumers are resolved at the final commit. Release the packed
      // source too, even if the application keeps the scene session open.
      if (index === cabin || failed || signal.aborted) chunks.length = 0;
    }
  }
  return {
    get level() { return level; },
    async promote(target) {
      check(Number.isInteger(target) && target >= 0 && target <= cabin, 'unknown stage');
      signal.throwIfAborted();
      if (failed) throw failed;
      while (level < target) {
        signal.throwIfAborted();
        pending ??= advance(level + 1).finally(() => { pending = undefined; });
        await pending;
      }
      return model.scene;
    },
    cancel() { controller.abort(); chunks.length = 0; },
  };
}
