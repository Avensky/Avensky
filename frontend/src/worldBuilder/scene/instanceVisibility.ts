import { InstancedMesh, Matrix4 } from "three";

/** Keep authored slots and resources alive when server-owned destruction changes. */
export function createInstanceVisibility(mesh: InstancedMesh, ids: readonly string[]) {
  const original = new Float32Array(mesh.instanceMatrix.array);
  const slots = new Map<string, number[]>();
  ids.forEach((id, index) => {
    const existing = slots.get(id);
    if (existing) existing.push(index);
    else slots.set(id, [index]);
  });
  const matrix = new Matrix4();
  const hidden = new Set<string>();
  let hiddenSlots = 0;
  const write = (index: number, visible: boolean) => {
    matrix.fromArray(original, index * 16);
    if (!visible) {
      // Collapse the geometry at its authored position. Preserve translation,
      // source geometry/material ownership, and the original conservative bounds.
      matrix.elements.fill(0, 0, 12);
    }
    mesh.setMatrixAt(index, matrix);
    mesh.instanceMatrix.addUpdateRange(index * 16, 16);
  };
  return {
    setHidden(next?: ReadonlySet<string>) {
      let writes = 0;
      for (const id of hidden) {
        if (next?.has(id)) continue;
        const indices = slots.get(id)!;
        for (const index of indices) write(index, true);
        writes += indices.length;
        hiddenSlots -= indices.length;
        hidden.delete(id);
      }
      for (const id of next ?? []) {
        if (hidden.has(id)) continue;
        const indices = slots.get(id);
        if (!indices) continue;
        for (const index of indices) write(index, false);
        writes += indices.length;
        hiddenSlots += indices.length;
        hidden.add(id);
      }
      if (writes) {
        mesh.instanceMatrix.needsUpdate = true;
        mesh.visible = hiddenSlots < mesh.count;
      }
      return writes;
    },
  };
}

/** Unrelated destroyed IDs must not rebuild water, lamps, or model batches. */
export function createVisibleItemsSelector<T extends { id: string }>() {
  let previous: T[] | undefined;
  let source: T[] | undefined;
  let hidden: ReadonlySet<string> | undefined;
  return (items: T[], hiddenIds?: ReadonlySet<string>): T[] => {
    if (items === source && hiddenIds === hidden) return previous!;
    source = items;
    hidden = hiddenIds;
    const visible = hiddenIds?.size ? items.filter(item => !hiddenIds.has(item.id)) : items;
    if (visible.length === items.length) return (previous = items);
    if (previous?.length === visible.length && visible.every((item, i) => item === previous![i]))
      return previous;
    return (previous = visible);
  };
}
