import {
  DynamicDrawUsage, InstancedMesh, Matrix4, Vector3, type BufferGeometry, type Material, type Object3D,
} from "three";
import { hidePlantProxies, plantPlacements, type PlantPlacement } from "./palmPlacements.ts";
import { applyTreeWind } from "../worldBuilder/scene/treeWind.ts";
import { weatherAt } from "./weather.ts";

export type GardenSpecies = "helios" | "datePalm" | "rose" | "oleander" | "laurel";
export type PlantModelId = GardenSpecies | "palm" | "palmFar" | "agave" | "tree" | "sycamore" | "bush" | "flower" | "sumac";
export type PlantModel = {
  parts: {geometry: BufferGeometry; material: Material | Material[]}[];
  updateTime?: (seconds:number) => void;
};
type Install = (id: PlantModelId, model: PlantModel) => void;
type Layer = { geometry: BufferGeometry };
type Candidate = { plant: PlantPlacement; score: number };
type Sector = { layers: Layer[]; plants: PlantPlacement[] };

// Limit instance count separately from the visibility radius. Keep the original
// silhouettes behind each tier, including when a private model fails to load.
const detail = {
  helios: [66, 6], datePalm: [66, 8], rose: [35, 5], oleander: [35, 6], laurel: [33, 4],
  palm: [105, 40], palmFar: [225, 78], tree: [165, 44], sycamore: [56, 6],
  bush: [95, 64], sumac: [95, 52], flower: [90, 48], agave: [93, 86],
} as const;
// Resolve the nearest tier first regardless of texture/GLB arrival order.
// A root appears exactly once, even when its primary species is over budget.
const priority: PlantModelId[] = ["helios", "datePalm", "rose", "oleander", "laurel", "sycamore",
  "palm", "palmFar", "flower", "bush", "sumac", "agave", "tree"];

function batch(root: Object3D, id: PlantModelId, model: PlantModel) {
  let bottom = Infinity, top = -Infinity, radius = 0;
  for (const {geometry} of model.parts) {
    const position = geometry.getAttribute("position");
    for (let i=0; i<position.count; i++) {
      radius = Math.max(radius, Math.hypot(position.getX(i), position.getZ(i)));
      bottom = Math.min(bottom, position.getY(i));
      top = Math.max(top, position.getY(i));
    }
  }
  if (!(radius>0 && top>bottom && Number.isFinite(radius + top - bottom))) return;
  const meshes = model.parts.map(({geometry,material}) => {
    const mesh = new InstancedMesh(geometry, material, detail[id][1]);
    mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    mesh.name = "palm-avenue-" + id;
    mesh.visible = false;
    mesh.count = 0;
    mesh.receiveShadow = true;
    root.add(mesh);
    return mesh;
  });
  const matrix = new Matrix4(), scale = new Vector3();
  const plants: PlantPlacement[] = [];
  const heights: number[] = [];
  const candidates: Candidate[] = [];
  return {
    candidates, plants,
    place(replaced: Set<PlantPlacement>) {
      candidates.sort((a,b) => a.score-b.score);
      plants.length = 0;
      for (const {plant:p} of candidates) {
        if (replaced.has(p)) continue;
        const i = plants.length;
        // Preserve the mapped crown envelope and bury the roots slightly in slopes.
        const sink = Math.min(.25,p.height*.08);
        const width = .94*p.radius/radius, height = (p.height+sink)/(top-bottom);
        matrix.makeRotationY(p.yaw);
        matrix.scale(scale.set(width,height,width));
        matrix.setPosition(p.x, p.y-sink-bottom*height, p.z);
        for (const mesh of meshes) mesh.setMatrixAt(i, matrix);
        heights[i] = height;
        plants.push(p);
        replaced.add(p);
        if (plants.length === detail[id][1]) break;
      }
      candidates.length = 0;
      for (const mesh of meshes) {
        mesh.visible = plants.length>0;
        mesh.count = plants.length;
        mesh.instanceMatrix.needsUpdate = true;
        if (mesh.visible) {
          mesh.computeBoundingSphere();
          if (mesh.boundingSphere) mesh.boundingSphere.radius += 2;
        }
      }
    },
    animate(seconds: number, wind: ReturnType<typeof weatherAt>) {
      if (!plants.length || id==="agave") return;
      model.updateTime?.(seconds);
      for (const mesh of meshes) {
        const buffer = mesh.instanceMatrix;
        for (let i=0; i<plants.length; i++) {
          const p = plants[i];
          applyTreeWind(buffer.array,16*i,heights[i],wind,seconds,p.x,p.z,(id==="helios" || id==="datePalm" || id.startsWith("palm")) ? 1.32 : .8);
        }
        buffer.needsUpdate = true;
      }
    },
    dispose() { for (const mesh of meshes) { root.remove(mesh); mesh.dispose(); } },
  };
}

function load(signal: AbortSignal, install: Install) {
  void import("./palmPlantModels.ts").then(({loadPlantModels}) => {
    if (!signal.aborted) loadPlantModels(signal,install);
  }).catch(() => { /* The road keeps its own plants if the detail chunk is offline. */ });
}

export function createPalmVegetation(root: Object3D, signal: AbortSignal, start = load) {
  const reduced = globalThis.matchMedia?.("(prefers-reduced-motion: reduce)");
  const sectors = new Map<string, Sector>();
  const batches = new Map<PlantModelId, NonNullable<ReturnType<typeof batch>>>();
  const replaced = new Set<PlantPlacement>();
  let x0 = Infinity, z0 = Infinity, last = -Infinity, dirty = false, still = false;
  let life: AbortController | undefined;
  function clear() {
    for (const b of batches.values()) b.dispose();
    batches.clear();
    replaced.clear();
    for (const {layers} of sectors.values()) hidePlantProxies(layers,replaced);
    sectors.clear();
    life?.abort();
    life = undefined;
  }
  signal.addEventListener("abort",clear,{once:true});

  function arrange(x: number, z: number) {
    for (const {plants} of sectors.values()) for (const plant of plants) {
      const dx = plant.x-x, dz = plant.z-z;
      const d2 = dx*dx+dz*dz;
      if (d2 > 235**2) continue;
      const score = Math.sqrt(d2) - (replaced.has(plant) ? 8 : 0);
      function offer(id: PlantModelId) {
        if (score <= detail[id][0]) batches.get(id)?.candidates.push({plant, score});
      }
      if (plant.kind==="tree") offer("sycamore");
      if (plant.kind==="palm") {
        offer(plant.height>=9.4 ? "helios" : "datePalm");
        offer("palmFar");
      }
      if (plant.kind==="flower") offer(plant.yaw<2.6 ? "rose" : "oleander");
      if (plant.kind==="bush" && plant.yaw<Math.PI) offer("laurel");
      offer(plant.kind==="bush" && plant.yaw>Math.PI && batches.has("sumac") ? "sumac" : plant.kind);
    }
    replaced.clear();
    for (const id of priority) batches.get(id)?.place(replaced);
    for (const {layers} of sectors.values()) hidePlantProxies(layers,replaced);
    x0=x; z0=z; dirty=false;
  }
  return {
    summary() {
      return Array.from(batches,([id,b])=>id+"="+b.plants.length).join(" ");
    },
    replace(key: string, layers: Layer[]) {
      if (signal.aborted || !key.startsWith("palm-")) return;
      const old = sectors.get(key);
      if (old) hidePlantProxies(old.layers,new Set());
      const plants = plantPlacements(layers);
      if (plants.length) sectors.set(key,{layers,plants});
      else sectors.delete(key);
      dirty = true;
      if (!sectors.size) return clear();
      if (life) return;
      const active = life = new AbortController();
      start(active.signal, (id,model) => {
        if (active.signal.aborted || batches.has(id)) return;
        const b = batch(root,id,model);
        if (b) { batches.set(id,b); dirty=true; }
      });
    },
    tick(x: number, z: number, now: number) {
      if (!batches.size || !Number.isFinite(x+z+now)) return false;
      const rebuild = dirty || Math.hypot(x-x0,z-z0)>5 || still!==!!reduced?.matches;
      still = !!reduced?.matches;
      if (rebuild) arrange(x,z);
      if (!still && replaced.size && (rebuild || now-last>=1000/15)) {
        last=now;
        const seconds = now/1000, wind = weatherAt(seconds,x,z);
        for (const b of batches.values()) b.animate(seconds,wind);
      }
      return rebuild;
    },
  };
}
