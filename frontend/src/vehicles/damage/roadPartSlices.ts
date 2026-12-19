import { staticVehicleBatchSources } from "../tools/staticVehicleBatches.ts";
import { BufferAttribute, BufferGeometry, Mesh, type Object3D } from "three";
import type { RoadPartKey } from "./roadParts.ts";

export type MeshFit = readonly [name: string, vertices: number, indices: number];
export type Bindings = Partial<Record<RoadPartKey, Mesh[]>>;
export type Slice = readonly [part: RoadPartKey, start: number, end: number];

export function indexFingerprint(geometry: BufferGeometry) {
  let hash = 2166136261;
  const values = geometry.index!.array;
  for (let i = 0; i < values.length; ++i) hash = Math.imul(hash ^ values[i], 16777619);
  return hash >>> 0;
}

// Leave the original in place for the panel, wrap, lamp and plate owners.
// The visible subsets borrow its attributes and finish. Only their indices
// belong to this instance. No vertex, UV or material buffers are rewritten.
export function sliceMesh(source: Mesh, cuts: Slice[], bindings: Bindings) {
  const index = source.geometry.index!.array;
  const ranges = new Map<RoadPartKey | "fixed", [number, number][]>();
  function add(key: RoadPartKey | "fixed", start: number, end: number) {
    if (start >= end) return;
    const sections = ranges.get(key) ?? [];
    sections.push([start * 3, end * 3]);
    ranges.set(key, sections);
  }
  let cursor = 0;
  for (const [key, start, end] of cuts) {
    add("fixed", cursor, start);
    add(key, start, end);
    cursor = end;
  }
  add("fixed", cursor, index.length / 3);
  const visible = source.visible;
  source.visible = false;
  const views = [...ranges].map(([key, sections]) => {
    const selected = index.slice(0, sections.reduce((n, [a,b]) => n+b-a, 0));
    let offset = 0;
    for (const [a,b] of sections) {
      selected.set(index.subarray(a,b), offset);
      offset += b-a;
    }
    const geometry = new BufferGeometry();
    geometry.attributes = source.geometry.attributes;
    geometry.setIndex(new BufferAttribute(selected, 1));
    const view = source.clone(false);
    // Prefix the matching BRZ door side so the existing local inspection
    // hinge carries these views too. Never expose a subset as a full batch.
    delete view.userData.staticVehicleParts;
    const side = key === "leftDoor" || key === "left" ? "Mesh139_" :
      key === "rightDoor" || key === "right" ? "Mesh162_" : "";
    view.name = side + "road-" + key + "-" + source.name;
    view.visible = visible;
    view.geometry = geometry;
    source.parent!.add(view);
    if (key !== "fixed") (bindings[key] ??= []).push(view);
    return { view, geometry };
  });
  return {
    sync() {
      for (const { view, geometry } of views) {
        view.material = source.material;
        geometry.attributes = source.geometry.attributes;
      }
    },
    dispose() {
      source.visible = visible;
      for (const { view, geometry } of views) {
        view.removeFromParent();
        geometry.attributes = {};
        geometry.dispose();
      }
    },
  };
}

export function roadPartSources(root: Object3D) {
  // Merged opaque siblings retain the original primitive order. Resolve
  // from the batch owner's provenance only, never unchecked GLTF extras.
  const named = new Map<string, Mesh>();
  const batches = new Map<Mesh, {batch: Mesh; start: number; end: number}>();
  root.traverse(node => {
    if (!(node instanceof Mesh)) return;
    named.set(node.name, node);
    const sources = staticVehicleBatchSources(node);
    if (!sources) return;
    let start = 0;
    for (const mesh of sources) {
      const end = start + (mesh.geometry.index?.count ?? mesh.geometry.attributes.position.count) / 3;
      named.set(mesh.name, mesh);
      batches.set(mesh, {batch:node, start, end});
      start = end;
    }
  });
  return { named, batches };
}

export type CheckedPart = readonly [MeshFit, number, RoadPartKey | Slice[]];

export function fitCheckedParts(root: Object3D, assemblies: readonly CheckedPart[]) {
  const { named, batches } = roadPartSources(root);
  const bindings: Bindings = {};
  const splits: ReturnType<typeof sliceMesh>[] = [];
  const fit = {
    bindings,
    sync() { for (const split of splits) split.sync(); },
    dispose() { for (const split of splits.splice(0)) split.dispose(); },
  };

  // A changed primitive could strand a pane, a handle or half a mirror.
  // Validate the complete export before touching visibility or the hierarchy.
  const meshes = assemblies.map(([[name]]) => named.get(name));
  if (!meshes.every((mesh, i): mesh is Mesh => {
    const [[, vertices, indices], hash] = assemblies[i];
    return mesh?.type === "Mesh" && !!(mesh.parent || batches.has(mesh)) &&
      mesh.geometry.attributes.position?.count === vertices &&
      mesh.geometry.index?.count === indices && indexFingerprint(mesh.geometry) === hash;
  })) return fit;

  const cuts = new Map<Mesh, Slice[]>();
  meshes.forEach((mesh, i) => {
    const parts = assemblies[i][2], batch = batches.get(mesh);
    if (typeof parts === "string" && !batch) {
      (bindings[parts] ??= []).push(mesh);
      return;
    }
    const owner = batch?.batch ?? mesh;
    const ranges = cuts.get(owner) ?? [];
    if (typeof parts === "string") ranges.push([parts, batch!.start, batch!.end]);
    else for (const [key, from, to] of parts) {
      const offset = batch?.start ?? 0;
      ranges.push([key, offset + from, offset + to]);
    }
    cuts.set(owner, ranges);
  });
  for (const [source, ranges] of cuts) splits.push(sliceMesh(source, ranges.sort((a,b) => a[1]-b[1]), bindings));
  return fit;
}
