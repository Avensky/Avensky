import { BufferAttribute, BufferGeometry, DynamicDrawUsage } from "three";

export type PlantKind = "palm" | "tree" | "bush" | "flower" | "agave";
// World-space root, height above it, horizontal reach and rotation in radians.
export type VergeModel = "GrassDetail04" | "GrassBigDetail01" | "ChamomileFlowersDetail02";
export type PlantPlacement = {
  vergeModel?: VergeModel;
  kind: PlantKind;
  x: number; y: number; z: number;
  height: number; radius: number; yaw: number;
};

type Layer = { geometry: BufferGeometry };
type Span = { plant: PlantPlacement; first: number; end: number; hidden: boolean };
// A single palm can contribute to five material batches. Keep the identity of
// the plant across those batches without retaining evicted stream geometry.
const tags = new WeakMap<BufferGeometry, Span[]>();

// Direct sites belong to a streamed geometry but have no proxy spans. In
// particular, hiding them must never replace the anchor's pavement index.
const direct = new WeakMap<BufferGeometry, PlantPlacement[]>();

function plantYaw(x:number,z:number) {
  const hash = Math.imul(Math.round(x*1000), 73856093) ^ Math.imul(Math.round(z*1000), 19349663);
  return (hash >>> 0) * (2*Math.PI/4294967296);
}

// Coastal fixtures already know the full crown dimensions. Record roots
// directly and keep their lifetime on this page, never on a signed sector.
export function bindPlantSites(anchor:BufferGeometry,plants:PlantPlacement[]) {
  direct.set(anchor,plants);
}

export function coastalPalmSites() {
  const sites=new Map<string,PlantPlacement>();
  return {
    plant(x:number,y:number,z:number,height:number,radius:number) {
      const id=[x,y,z].map(n=>Math.round(n*1000)).join("/");
      sites.set(id,{kind:"palm",x,y,z,height,radius,yaw:plantYaw(x,z)});
    },
    bind(layers:{layer:number;geometry:BufferGeometry}[]) {
      if(!sites.size)return layers;
      // A short median can contain a palm without any nearby fixtures.
      // An empty anchor owns metadata only, with no trunk or leaf faces.
      if(!layers.length)layers.push({layer:12,geometry:new BufferGeometry()
        .setAttribute("position",new BufferAttribute(new Float32Array(0),3))});
      bindPlantSites(layers[0].geometry,[...sites.values()]);
      return layers;
    },
  };
}

export function plantRecorder(batches: Map<number, number[]>) {
  const sites: PlantPlacement[] = [];
  let measure: ((p: number[]) => void) | undefined;
  function capture(a: number[], b: number[], c: number[]) {
    if (!measure) return false;
    measure(a); measure(b); measure(c);
    return true;
  }
  function bind(anchor?: BufferGeometry) {
    if (!sites.length) return;
    if (!anchor) throw Error("Plant instances require a street geometry.");
    direct.set(anchor, sites.slice());
  }
  const byColor = new Map<number, Span[]>();
  function draw(kind: PlantKind, [x,y,z]: number[], emit: () => void, instances = false) {
    // Size the replacement from the actual silhouette. Derive its orientation
    // independently so recording a plant never advances the brush's seed.
    const plant = { kind, x, y, z, height: 0, radius: 0, yaw: plantYaw(x,z) };
    let radiusSquared = 0;
    function include(u: number, h: number, v: number) {
      const dx = u - x, dz = v - z;
      radiusSquared = Math.max(radiusSquared, dx*dx + dz*dz);
      plant.height = Math.max(plant.height, h - y);
    }
    // Measure the original silhouette in place. Do not retain vertices,
    // normals or a hidden index when the renderer only needs an instance.
    if (instances) {
      measure = p => include(p[0], p[1], p[2]);
      try { emit(); } finally { measure = undefined; }
      plant.radius = Math.sqrt(radiusSquared);
      sites.push(plant);
      return;
    }
    const starts = new Map<number, number>();
    for (const [color, data] of batches) starts.set(color, data.length);
    emit();
    for (const [color, data] of batches) {
      const start = starts.get(color) ?? 0;
      if (start === data.length) continue;
      for (let i = start; i < data.length; i += 3) {
        include(data[i], data[i+1], data[i+2]);
      }
      let spans = byColor.get(color);
      if (!spans) byColor.set(color, spans = []);
      spans.push({ plant, first: start/3, end: data.length/3, hidden: false });
    }
    plant.radius = Math.sqrt(radiusSquared);
  }
  function tag(color: number, geometry: BufferGeometry) {
    const spans = byColor.get(color);
    if (spans) tags.set(geometry, spans.map(span => ({ ...span })));
  }
  return { draw, tag, bind, capture };
}

export function plantPlacements(layers: Iterable<Layer>): PlantPlacement[] {
  const plants = new Set<PlantPlacement>();
  for (const { geometry } of layers) {
    for (const plant of direct.get(geometry) ?? []) plants.add(plant);
    for (const span of tags.get(geometry) ?? []) plants.add(span.plant);
  }
  return [...plants];
}

// Only hide plants whose model instances are ready. Passing an empty set
// restores the original triangles. Keep one index per changed batch so moving
// the detail radius never reallocates GPU buffers or edits positions/normals.
export function hidePlantProxies(layers: Iterable<Layer>, replaced: ReadonlySet<PlantPlacement>) {
  for (const { geometry } of layers) {
    const spans = tags.get(geometry);
    if (!spans) continue;
    let changed = false;
    for (const span of spans) {
      const hidden = replaced.has(span.plant);
      if (hidden !== span.hidden) changed = true;
      span.hidden = hidden;
    }
    if (!changed) continue;
    const count = geometry.getAttribute("position").count;
    let index = geometry.getIndex();
    if (!index) {
      const data = count >= 65535 ? new Uint32Array(count) : new Uint16Array(count);
      index = new BufferAttribute(data, 1).setUsage(DynamicDrawUsage);
      geometry.setIndex(index);
    }
    // Preserve every gap between plants, including rocks, road paint and
    // bikeway detail that share a palette entry with the vegetation.
    let input = 0, output = 0;
    for (const span of spans) {
      if (!span.hidden) continue;
      while (input < span.first) index.array[output++] = input++;
      input = span.end;
    }
    while (input < count) index.array[output++] = input++;
    geometry.setDrawRange(0, output);
    index.needsUpdate = true;
  }
}

/** Keep low beds in the same instance pass, including sectors without a lamp. */
export function attachVerge(layers:{layer:number;geometry:BufferGeometry}[],plants:PlantPlacement[]) {
  if(!layers.length)layers.push({layer:12,geometry:new BufferGeometry()
    .setAttribute("position",new BufferAttribute(new Float32Array(0),3))});
  const anchor=layers[0].geometry;
  direct.set(anchor,[...(direct.get(anchor)??[]),...plants]);
}

// Keep historical brush geometry available for offline road measurements.
// Before the first upload to the shared scene, move tree sites to metadata
// and compact brush-only batches. Never rewrite an indexed street mesh.
export function archiveTreeMeshes(layers: Iterable<Layer>) {
  for (const {geometry} of layers) {
    const spans=tags.get(geometry);
    if (!spans || geometry.index || spans.some(s=>s.hidden)) continue;
    const trees=spans.filter(s=>s.plant.kind==="palm" || s.plant.kind==="tree");
    if (!trees.length) continue;
    const attrs=Object.values(geometry.attributes);
    if (attrs.some(a=>!(a instanceof BufferAttribute))) continue;
    const count=geometry.getAttribute("position").count;
    let removed=0;
    const keep:Span[]=[];
    const sites=new Set(direct.get(geometry));
    for (const span of spans) {
      if (span.plant.kind==="palm" || span.plant.kind==="tree") {
        sites.add(span.plant);
        removed+=span.end-span.first;
      } else keep.push({...span,first:span.first-removed,end:span.end-removed});
    }
    for (const [name,a] of Object.entries(geometry.attributes) as [string,BufferAttribute][]) {
      const n=a.itemSize;
      const data=a.array.slice(0,(count-removed)*n);
      let start=0,out=0;
      for (const tree of trees) {
        data.set(a.array.subarray(start*n,tree.first*n),out*n);
        out+=tree.first-start;
        start=tree.end;
      }
      data.set(a.array.subarray(start*n),out*n);
      geometry.setAttribute(name,new BufferAttribute(data,n,a.normalized));
    }
    tags.set(geometry,keep);
    direct.set(geometry,[...sites]);
    geometry.computeBoundingSphere();
  }
}
