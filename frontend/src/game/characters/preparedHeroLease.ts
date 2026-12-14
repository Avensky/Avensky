import { Mesh, type Material, type Object3D } from "three";

type PreparedModel = { root: Object3D; dispose(): void };
type Entry<T extends PreparedModel, P> = {
  key: string; variant: string; preview: P; model: T; create: () => T; owner?: symbol; revision: number;
  restore(): void; retired: boolean;
};

/** Stable appearance identity, independent of portrait/garage asset tiers and
 * object insertion order. The cache never becomes part of a saved character. */
export function preparedHeroKey(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(preparedHeroKey).join(",")}]`;
  if (value && typeof value === "object") return "{" + Object.entries(value).filter(([, item]) => item !== undefined)
    .sort(([a], [b]) => a.localeCompare(b)).map(([key, item]) => `${JSON.stringify(key)}:${preparedHeroKey(item)}`).join(",") + "}";
  return JSON.stringify(value) ?? "null";
}

/** A released hero must not retain an old mixer pose, first-person mask,
 * raycast override or root transform. Geometry/material ownership stays with
 * the prepared model; source GLTF resources are never disposed here. */
export function captureHeroRest(root: Object3D) {
  const rest: (() => void)[] = [];
  const materials = new Set<Material>();
  root.traverse(object => {
    const position = object.position.clone(), rotation = object.quaternion.clone(), scale = object.scale.clone();
    const visible = object.visible, raycast = object.raycast;
    const weights = object instanceof Mesh ? object.morphTargetInfluences?.slice() : undefined;
    if (object instanceof Mesh) for (const material of Array.isArray(object.material) ? object.material : [object.material]) materials.add(material);
    rest.push(() => {
      object.position.copy(position); object.quaternion.copy(rotation); object.scale.copy(scale);
      object.visible = visible; object.raycast = raycast;
      if (weights && object instanceof Mesh && object.morphTargetInfluences)
        weights.forEach((weight, index) => { object.morphTargetInfluences![index] = weight; });
    });
  });
  for (const material of materials) {
    const compile = material.onBeforeCompile, key = material.customProgramCacheKey;
    rest.push(() => {
      // Dynamic hair contact and garage lighting wrappers can clean up in
      // different parent/child order. Restore their prepared baseline after
      // every outgoing controller has stopped, not a stale wrapper closure.
      if (material.onBeforeCompile !== compile || material.customProgramCacheKey !== key) {
        material.onBeforeCompile = compile; material.customProgramCacheKey = key; material.needsUpdate = true;
      }
    });
  }
  return () => { root.removeFromParent(); rest.forEach(restore => restore()); root.updateMatrixWorld(true); };
}

/** One owner per prepared Object3D. An overlapping scene waits for release;
 * acquiring cannot steal a live parent's object or fit a duplicate hero.
 * Keep at most one idle selected hero for garage/world/boarding handoffs. */
export function createPreparedHeroLeasePool<T extends PreparedModel, P>() {
  const entries = new Set<Entry<T, P>>(), listeners = new Set<() => void>();
  let version = 0;
  const notify = () => { version++; [...listeners].forEach(listener => listener()); };
  const dispose = (entry: Entry<T, P>) => { entries.delete(entry); entry.model.root.removeFromParent(); entry.model.dispose(); };
  function trim(keep?: Entry<T, P>) {
    for (const entry of entries) if (!entry.owner && entry !== keep) dispose(entry);
  }
  return {
    subscribe(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener); }; },
    version: () => version,
    preview(key: string) { return [...entries].reverse().find(entry => !entry.retired && entry.key === key)?.preview; },
    acquire(key: string, preview: P, owner: symbol, create: () => T, variant = "") {
      let entry = [...entries].reverse().find(item => !item.retired && item.key === key);
      if (entry?.owner && (entry.owner !== owner || entry.create !== create)) return null;
      if (entry && !entry.owner && entry.variant !== variant) { dispose(entry); entry = undefined; }
      if (!entry) {
        const model = create();
        entry = { key, variant, preview, model, create, restore: captureHeroRest(model.root), revision: 0, retired: false };
        entries.add(entry);
        queueMicrotask(notify);
      }
      // React's synchronous effect replay can reacquire its own lease. A stale
      // cleanup ticket must never release the new owner/committed render.
      entry.owner = owner;
      entry.create = create;
      const held = entry, revision = ++held.revision;
      trim();
      return {
        model: held.model,
        publish(nextKey: string, nextPreview: P) {
          if (held.owner !== owner || held.revision !== revision || held.retired) return;
          if (held.key === nextKey && held.preview === nextPreview) return;
          held.key = nextKey; held.preview = nextPreview; notify();
        },
        release(beforeRestore?: () => void) {
          if (held.owner !== owner || held.revision !== revision) return;
          beforeRestore?.();
          held.owner = undefined; held.restore();
          if (held.retired) dispose(held); else trim(held);
          notify();
        },
      };
    },
    clear() {
      for (const entry of entries) { entry.retired = true; if (!entry.owner) dispose(entry); }
      notify();
    },
    inspect() { return { prepared: entries.size, active: [...entries].filter(entry => entry.owner).length }; },
  };
}
